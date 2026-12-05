import type { FastifyInstance, LightMyRequestResponse } from "fastify";
import { describe, expect, it } from "vitest";
import { buildApp } from "./app.js";
import { buildSignedText } from "./auth.js";
import {
  T0,
  createBackupHarness,
  type BackupChallenge,
  type BackupKey,
} from "./backup-test-support.js";
import { BACKUP_BODY_LIMIT } from "./backups.js";
import { BACKUP_CREATE_LIMIT } from "./ip-rate-limit.js";
import { MemoryStore } from "./store/memory-store.js";

const harness = createBackupHarness();
const { newBackupKey, backupIdOf } = harness;

const BLOCK = 64 * 1024;
const MAX_BYTES = 4 * 1024 * 1024;

/** Standard base64 of `size` bytes. */
function cipher(size: number, fill = 7): string {
  return Buffer.alloc(size, fill).toString("base64");
}

interface PutOptions {
  /** The key that signs; by default the key whose backup is written. */
  readonly signer?: BackupKey;
  readonly fields?: Record<string, unknown>;
  readonly ip?: string;
  /** Leaves out the public key of the first write. */
  readonly anonymous?: boolean;
}

/** Sends a signed `PUT`; the body carries the key of the first write. */
async function put(
  app: FastifyInstance,
  key: BackupKey,
  options: PutOptions = {},
): Promise<LightMyRequestResponse> {
  const backupId = backupIdOf(key);
  const url = `/v1/backups/${backupId}`;
  const issued = await app.inject({
    method: "POST",
    url: `${url}/challenges`,
  });
  const { challengeId, nonce } = issued.json<BackupChallenge>();
  const payload = JSON.stringify({
    ...(options.anonymous === true ? {} : { publicKey: key.publicKey }),
    schemaVersion: 1,
    counter: 1,
    ciphertext: cipher(BLOCK),
    ...options.fields,
  });
  const text = buildSignedText({
    method: "PUT",
    url,
    challengeId,
    nonce,
    body: Buffer.from(payload),
  });
  return app.inject({
    method: "PUT",
    url,
    payload,
    headers: {
      "content-type": "application/json",
      "x-challenge-id": challengeId,
      "x-signature": (options.signer ?? key).sign(text),
      ...(options.ip === undefined ? {} : { "x-forwarded-for": options.ip }),
    },
  });
}

const putHere = (key: BackupKey, options?: PutOptions) =>
  put(harness.app, key, options);

describe("PUT /v1/backups/{id}", () => {
  it("registers the key on the first write and stores the same bytes", async () => {
    const key = newBackupKey();
    const response = await putHere(key, {
      fields: { ciphertext: cipher(BLOCK, 9), counter: 5 },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ counter: 5 });

    const stored = await harness.store.getBackup(backupIdOf(key));
    expect(stored?.publicKey).toBe(key.publicKey);
    expect(stored?.createdAtMs).toBe(T0);
    const read = await harness.signedCall(key, "GET", backupIdOf(key));
    expect(read.json<{ ciphertext: string }>().ciphertext).toBe(
      cipher(BLOCK, 9),
    );
  });

  it("accepts a higher counter and refuses an equal or lower one", async () => {
    const key = newBackupKey();
    await putHere(key, { fields: { counter: 5 } });
    expect((await putHere(key, { fields: { counter: 6 } })).statusCode).toBe(
      200,
    );
    for (const counter of [6, 2]) {
      const stale = await putHere(key, { fields: { counter } });
      expect(stale.statusCode).toBe(409);
      expect(stale.json()).toEqual({ error: "counter too low" });
    }
  });

  it("answers 401 when another key than the registered one signs", async () => {
    const key = newBackupKey();
    await putHere(key);
    const response = await putHere(key, {
      signer: newBackupKey(),
      fields: { counter: 2 },
    });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: "unauthorized" });
  });

  it("answers 401 when the key of the body did not sign the first write", async () => {
    const response = await putHere(newBackupKey(), { signer: newBackupKey() });
    expect(response.statusCode).toBe(401);
  });

  it("answers 400 for a malformed backup id", async () => {
    const response = await harness.app.inject({
      method: "PUT",
      url: "/v1/backups/short",
      payload: {},
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid backupId" });
  });

  it.each([
    ["missing", { anonymous: true }],
    ["malformed", { fields: { publicKey: "AAAA" } }],
    ["not a string", { fields: { publicKey: 7 } }],
  ])(
    "answers 400 for a %s public key on the first write",
    async (_n, extra) => {
      const response = await putHere(newBackupKey(), extra);
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "invalid publicKey" });
    },
  );

  it.each([
    ["schemaVersion 0", { schemaVersion: 0 }],
    ["schemaVersion 65536", { schemaVersion: 65_536 }],
    ["schemaVersion fraction", { schemaVersion: 1.5 }],
    ["counter 0", { counter: 0 }],
    ["counter fraction", { counter: 1.5 }],
    ["counter text", { counter: "1" }],
    ["counter above safe", { counter: 2 ** 53 }],
    ["ciphertext not text", { ciphertext: 5 }],
    ["ciphertext non canonical", { ciphertext: `${cipher(BLOCK)}\n` }],
    ["ciphertext url alphabet", { ciphertext: "_-8=" }],
    ["ciphertext empty", { ciphertext: "" }],
    ["ciphertext 65 537 bytes", { ciphertext: cipher(BLOCK + 1) }],
  ])("answers 400 for %s", async (_name, fields) => {
    const response = await putHere(newBackupKey(), { fields });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid body" });
  });

  it("stores 4 MiB, the largest backup", async () => {
    const response = await putHere(newBackupKey(), {
      fields: { ciphertext: cipher(MAX_BYTES) },
    });
    expect(response.statusCode).toBe(200);
  });

  it("answers 413 from the handler for 4 MiB and one byte", async () => {
    const response = await putHere(newBackupKey(), {
      fields: { ciphertext: cipher(MAX_BYTES + 1) },
    });
    expect(response.statusCode).toBe(413);
    expect(response.json()).toEqual({ error: "backup too large" });
  });

  it("lets the route limit refuse 4 MiB and 64 KiB, not the default 1 MiB", async () => {
    expect(BACKUP_BODY_LIMIT).toBe(5_600_000);
    const response = await putHere(newBackupKey(), {
      fields: { ciphertext: cipher(MAX_BYTES + BLOCK) },
    });
    expect(response.statusCode).toBe(413);
  });
});

/** An app with its own clock that trusts the proxy header. */
function proxiedApp(maxBackups?: number): {
  app: FastifyInstance;
  setNow: (ms: number) => void;
} {
  let now = T0;
  const app = buildApp({
    store: new MemoryStore(),
    clock: { nowMs: () => now },
    trustProxy: true,
    ...(maxBackups === undefined ? {} : { maxBackups }),
  });
  return { app, setNow: (ms) => (now = ms) };
}

describe("limits of new backups", () => {
  it("limits the new backups of one IP address per day", async () => {
    const { app, setNow } = proxiedApp();
    const ip = { ip: "203.0.113.5" };
    const first = newBackupKey();
    expect((await put(app, first, ip)).statusCode).toBe(200);
    for (let i = 1; i < BACKUP_CREATE_LIMIT; i += 1) {
      expect((await put(app, newBackupKey(), ip)).statusCode).toBe(200);
    }
    const refused = await put(app, newBackupKey(), ip);
    expect(refused.statusCode).toBe(429);
    expect(refused.json()).toEqual({ error: "too many requests" });

    const update = { ...ip, fields: { counter: 2 } };
    expect((await put(app, first, update)).statusCode).toBe(200);
    const other = { ip: "203.0.113.6" };
    expect((await put(app, newBackupKey(), other)).statusCode).toBe(200);

    setNow(T0 + 24 * 60 * 60 * 1000);
    expect((await put(app, newBackupKey(), ip)).statusCode).toBe(200);
  });

  it("refuses a new backup over the global ceiling, not an update", async () => {
    const { app } = proxiedApp(2);
    const first = newBackupKey();
    expect((await put(app, first)).statusCode).toBe(200);
    expect((await put(app, newBackupKey())).statusCode).toBe(200);
    expect((await put(app, newBackupKey())).statusCode).toBe(429);
    const update = await put(app, first, { fields: { counter: 2 } });
    expect(update.statusCode).toBe(200);
  });
});
