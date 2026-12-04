import { describe, expect, it } from "vitest";
import { CHALLENGE_TTL_MS } from "./auth.js";
import { parseBackupId } from "./backup-auth.js";
import {
  T0,
  buildProxiedApp,
  createBackupHarness,
  statusFromIp,
  type BackupKey,
} from "./backup-test-support.js";
import { CHALLENGE_LIMIT } from "./ip-rate-limit.js";

const harness = createBackupHarness();
const { signedCall, newBackupKey, backupIdOf, challenge } = harness;

const CIPHERTEXT = Uint8Array.from([0, 1, 2, 250, 251, 252, 253, 254, 255]);

/** Stores a backup of the key directly; returns its id. */
async function seed(key: BackupKey): Promise<string> {
  const backupId = backupIdOf(key);
  await harness.store.putBackup(
    {
      backupId,
      publicKey: key.publicKey,
      schemaVersion: 1,
      counter: 7,
      ciphertext: CIPHERTEXT,
      createdAtMs: T0 - 2000,
      updatedAtMs: T0 - 1000,
    },
    100,
  );
  return backupId;
}

async function seeded(): Promise<{ key: BackupKey; id: string }> {
  const key = newBackupKey();
  return { key, id: await seed(key) };
}

describe("parseBackupId", () => {
  const sixteen = Buffer.alloc(16, 1).toString("base64url");

  it("accepts canonical base64url of 16 bytes", () => {
    expect(parseBackupId(sixteen)).toBe(sixteen);
  });

  it.each([
    ["too short", Buffer.alloc(15, 1).toString("base64url")],
    ["too long", Buffer.alloc(17, 1).toString("base64url")],
    ["padded", Buffer.alloc(16, 1).toString("base64")],
    ["non canonical", `${sixteen.slice(0, -1)}B`],
    ["outside the alphabet", `${sixteen.slice(0, -1)}!`],
  ])("rejects %s", (_name, text) => {
    expect(parseBackupId(text)).toBeNull();
  });
});

describe("POST /v1/backups/{id}/challenges", () => {
  it("issues a challenge, also for an unknown backup", async () => {
    const id = backupIdOf(newBackupKey());
    const response = await harness.app.inject({
      method: "POST",
      url: `/v1/backups/${id}/challenges`,
    });
    expect(response.statusCode).toBe(201);
    const body = response.json<Record<string, unknown>>();
    expect(Object.keys(body).sort()).toEqual([
      "challengeId",
      "expiresAt",
      "nonce",
    ]);
    expect(body["expiresAt"]).toBe(T0 + CHALLENGE_TTL_MS);
    const stored = await harness.store.takeChallenge(
      body["challengeId"] as string,
    );
    expect(stored?.deviceId).toBe(`backup:${id}`);
  });

  it.each([
    ["too short", Buffer.alloc(15, 1).toString("base64url")],
    ["too long", Buffer.alloc(17, 1).toString("base64url")],
    [
      "non canonical",
      `${Buffer.alloc(16, 1).toString("base64url").slice(0, -1)}B`,
    ],
    ["outside the alphabet", "!".repeat(22)],
  ])("answers 400 to an id that is %s", async (_name, id) => {
    const response = await harness.app.inject({
      method: "POST",
      url: `/v1/backups/${id}/challenges`,
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid backupId" });
  });

  it("limits the requests per IP", async () => {
    const app = buildProxiedApp();
    const id = backupIdOf(newBackupKey());
    const request = {
      method: "POST" as const,
      url: `/v1/backups/${id}/challenges`,
    };
    for (let i = 0; i < CHALLENGE_LIMIT; i += 1) {
      expect(await statusFromIp(app, request, "10.0.0.1")).toBe(201);
    }
    expect(await statusFromIp(app, request, "10.0.0.1")).toBe(429);
    expect(await statusFromIp(app, request, "10.0.0.2")).toBe(201);
  });
});

describe("rate limit of GET and DELETE /v1/backups/{id}", () => {
  it.each(["GET", "DELETE"] as const)("limits %s per IP", async (method) => {
    const app = buildProxiedApp();
    const id = backupIdOf(newBackupKey());
    const request = { method, url: `/v1/backups/${id}` };
    for (let i = 0; i < CHALLENGE_LIMIT; i += 1) {
      expect(await statusFromIp(app, request, "10.0.0.1")).not.toBe(429);
    }
    const limited = await app.inject({
      ...request,
      headers: { "x-forwarded-for": "10.0.0.1" },
    });
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toEqual({ error: "too many requests" });
    expect(await statusFromIp(app, request, "10.0.0.2")).not.toBe(429);
  });
});

describe("GET /v1/backups/{id}", () => {
  it("returns the backup to the holder of the key", async () => {
    const { key, id } = await seeded();
    const response = await signedCall(key, "GET", id);
    expect(response.statusCode).toBe(200);
    const body = response.json<{
      schemaVersion: number;
      counter: number;
      ciphertext: string;
      updatedAt: number;
    }>();
    expect(body.schemaVersion).toBe(1);
    expect(body.counter).toBe(7);
    expect(body.updatedAt).toBe(T0 - 1000);
    expect(new Uint8Array(Buffer.from(body.ciphertext, "base64"))).toEqual(
      CIPHERTEXT,
    );
  });

  it("answers 404 to an unknown backup, signed or not", async () => {
    const key = newBackupKey();
    const id = backupIdOf(key);
    for (const signed of [true, false]) {
      const response = await signedCall(key, "GET", id, { signed });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "unknown backup" });
    }
  });

  it("answers 404 without any header and 400 to a bad id", async () => {
    const id = backupIdOf(newBackupKey());
    expect(
      (await harness.app.inject({ method: "GET", url: `/v1/backups/${id}` }))
        .statusCode,
    ).toBe(404);
    expect(
      (await harness.app.inject({ method: "GET", url: "/v1/backups/short" }))
        .statusCode,
    ).toBe(400);
  });

  it("consumes the challenge of an unknown backup", async () => {
    const key = newBackupKey();
    const id = backupIdOf(key);
    const given = await challenge(id);
    await signedCall(key, "GET", id, { challenge: given });
    expect(await harness.store.takeChallenge(given.challengeId)).toBeNull();
  });

  describe("answers 401", () => {
    async function expectUnauthorized(
      run: (key: BackupKey, id: string) => ReturnType<typeof signedCall>,
    ): Promise<void> {
      const { key, id } = await seeded();
      const response = await run(key, id);
      expect(response.statusCode).toBe(401);
      expect(response.json()).toEqual({ error: "unauthorized" });
    }

    it("without headers", async () => {
      const { id } = await seeded();
      const response = await harness.app.inject({
        method: "GET",
        url: `/v1/backups/${id}`,
      });
      expect(response.statusCode).toBe(401);
    });

    it("without a signature", async () => {
      await expectUnauthorized((key, id) =>
        signedCall(key, "GET", id, { signed: false }),
      );
    });

    it("to a signature of another key", async () => {
      await expectUnauthorized((_key, id) =>
        signedCall(newBackupKey(), "GET", id),
      );
    });

    it("to a signature of another method", async () => {
      await expectUnauthorized((key, id) =>
        signedCall(key, "GET", id, { signedAs: { method: "DELETE" } }),
      );
    });

    it("to a signature of another URL", async () => {
      await expectUnauthorized((key, id) =>
        signedCall(key, "GET", id, { signedAs: { url: "/v1/backups/x" } }),
      );
    });

    it("to a reused challenge", async () => {
      const { key, id } = await seeded();
      const given = await challenge(id);
      const first = await signedCall(key, "GET", id, { challenge: given });
      expect(first.statusCode).toBe(200);
      const second = await signedCall(key, "GET", id, { challenge: given });
      expect(second.statusCode).toBe(401);
    });

    it("to an expired challenge", async () => {
      const { key, id } = await seeded();
      const given = await challenge(id);
      harness.setNow(T0 + CHALLENGE_TTL_MS);
      const response = await signedCall(key, "GET", id, { challenge: given });
      expect(response.statusCode).toBe(401);
    });

    it("to a challenge issued for another backup", async () => {
      const { key, id } = await seeded();
      const other = await challenge(backupIdOf(newBackupKey()));
      const response = await signedCall(key, "GET", id, { challenge: other });
      expect(response.statusCode).toBe(401);
    });

    it("and consumes the challenge after a bad signature", async () => {
      const { key, id } = await seeded();
      const given = await challenge(id);
      const bad = await signedCall(newBackupKey(), "GET", id, {
        challenge: given,
      });
      expect(bad.statusCode).toBe(401);
      const retry = await signedCall(key, "GET", id, { challenge: given });
      expect(retry.statusCode).toBe(401);
    });
  });
});

describe("DELETE /v1/backups/{id}", () => {
  it("deletes the backup", async () => {
    const { key, id } = await seeded();
    const response = await signedCall(key, "DELETE", id);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({});
    expect((await signedCall(key, "GET", id)).statusCode).toBe(404);
  });

  it("keeps the backup after a bad signature", async () => {
    const { key, id } = await seeded();
    const response = await signedCall(newBackupKey(), "DELETE", id);
    expect(response.statusCode).toBe(401);
    expect((await signedCall(key, "GET", id)).statusCode).toBe(200);
  });

  it("answers 404 to an unknown backup", async () => {
    const key = newBackupKey();
    const response = await signedCall(key, "DELETE", backupIdOf(key));
    expect(response.statusCode).toBe(404);
  });
});
