import { base64urlDecode, type Sodium } from "@parapka/crypto";
import { buildSignedText } from "@parapka/protocol";
import { beforeAll, describe, expect, it } from "vitest";
import { webSha256 } from "../platform/sha256";
import { createWebSodium } from "../platform/web-sodium";
import { createBackupClient, type BackupClient } from "./backup-client";
import { hex, type RelayFetch } from "./relay-client";
import { RelayError } from "./relay-error";

const CHALLENGE = { challengeId: "c1", nonce: "n1", expiresAt: 1 };
const BACKUP_ID = "AAAAAAAAAAAAAAAAAAAAAA";
const PATH = `/v1/backups/${BACKUP_ID}`;
const BASE = "http://relay";
const encoder = new TextEncoder();

interface Answer {
  status: number;
  body?: string;
}
interface Call {
  url: string;
  init: Parameters<RelayFetch>[1];
}

let sodium: Sodium;
let keys: ReturnType<Sodium["signKeyPair"]>;

beforeAll(async () => {
  sodium = await createWebSodium();
  keys = sodium.signKeyPair();
});

/** `challenge` answers the first call, `answer` the second; an `Error` fails the network. */
function setup(
  answer: Answer = { status: 200, body: "{}" },
  challenge: Answer | Error = {
    status: 201,
    body: JSON.stringify(CHALLENGE),
  },
) {
  const calls: Call[] = [];
  const fetch: RelayFetch = (url, init) => {
    calls.push({ url, init });
    const next = calls.length === 1 ? challenge : answer;
    if (next instanceof Error) return Promise.reject(next);
    return Promise.resolve({
      status: next.status,
      text: () => Promise.resolve(next.body ?? ""),
    });
  };
  const client = createBackupClient({
    baseUrl: `${BASE}/`,
    fetch,
    sodium,
    sha256: webSha256,
    backupId: BACKUP_ID,
    authPrivateKey: keys.privateKey,
  });
  return { calls, client };
}

async function expectKind(promise: Promise<unknown>, kind: string) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(RelayError);
  expect((error as RelayError).kind).toBe(kind);
}

/** Verifies the signature of `call` against the text built from `body`. */
async function verifies(call: Call, method: string, body: string) {
  const text = buildSignedText({
    method,
    url: PATH,
    challengeId: "c1",
    nonce: "n1",
    bodyHashHex: hex(await webSha256(encoder.encode(body))),
  });
  return sodium.verify(
    base64urlDecode(call.init.headers["X-Signature"] ?? ""),
    encoder.encode(text),
    keys.publicKey,
  );
}

const request = { schemaVersion: 1, counter: 1, ciphertext: "żó==" };

describe("backup client", () => {
  it("asks for a challenge first, then sends the signed PUT", async () => {
    const { calls, client } = setup({ status: 200, body: '{"counter":1}' });
    expect(await client.putBackup(request)).toEqual({ counter: 1 });
    expect(calls.map((c) => [c.init.method, c.url])).toEqual([
      ["POST", `${BASE}${PATH}/challenges`],
      ["PUT", `${BASE}${PATH}`],
    ]);
    expect(calls[0]?.init).toEqual({ method: "POST", headers: {} });
    const put = calls[1] as Call;
    expect(Object.keys(put.init.headers).sort()).toEqual([
      "X-Challenge-Id",
      "X-Signature",
      "content-type",
    ]);
    expect(put.init.headers["content-type"]).toBe("application/json");
    expect(put.init.headers["X-Challenge-Id"]).toBe("c1");
    expect(put.init.body).toBe(JSON.stringify(request));
    expect(await verifies(put, "PUT", JSON.stringify(request))).toBe(true);
    expect(await verifies(put, "PUT", "")).toBe(false);
  });

  it.each([
    ["GET", (c: BackupClient) => c.getBackup()],
    ["DELETE", (c: BackupClient) => c.deleteBackup()],
  ])("signs %s over an empty body", async (method, run) => {
    const { calls, client } = setup();
    await run(client);
    const call = calls[1] as Call;
    expect(call.init.method).toBe(method);
    expect(call.init.body).toBeUndefined();
    expect(Object.keys(call.init.headers).sort()).toEqual([
      "X-Challenge-Id",
      "X-Signature",
    ]);
    expect(await verifies(call, method, "")).toBe(true);
  });

  it.each([
    [400, "invalid"],
    [401, "unauthorized"],
    [404, "notFound"],
    [409, "conflict"],
    [413, "tooLarge"],
    [429, "rateLimited"],
    [500, "server"],
  ])("maps status %i to %s", async (status, kind) => {
    await expectKind(setup({ status }).client.putBackup(request), kind);
    await expectKind(setup({ status }).client.getBackup(), kind);
  });

  it("maps a failed challenge to its kind", async () => {
    await expectKind(
      setup(undefined, { status: 429 }).client.getBackup(),
      "rateLimited",
    );
  });

  it("fails on a network error", async () => {
    await expectKind(
      setup(undefined, new Error("offline")).client.getBackup(),
      "network",
    );
  });

  it("fails on an unparsable answer", async () => {
    const { client } = setup({ status: 200, body: "<html>" });
    await expectKind(client.getBackup(), "server");
  });

  it("does not treat 404 of a delete as an error", async () => {
    const { client } = setup({ status: 404 });
    await expect(client.deleteBackup()).resolves.toBeUndefined();
  });

  it("fails a delete on other statuses", async () => {
    await expectKind(
      setup({ status: 401 }).client.deleteBackup(),
      "unauthorized",
    );
  });
});
