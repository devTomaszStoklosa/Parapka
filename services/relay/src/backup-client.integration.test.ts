import { createBackupClient } from "../../../apps/mobile/src/net/backup-client";
import type { RelayFetch } from "../../../apps/mobile/src/net/relay-client";
import { webSha256 } from "../../../apps/mobile/src/platform/sha256";
import { createWebSodium } from "../../../apps/mobile/src/platform/web-sodium";
import {
  base64urlEncode,
  deriveBackupKeys,
  generateRecoveryKey,
  sealBackup,
  type Sodium,
} from "@parapka/crypto";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, expect, it } from "vitest";
import { buildApp } from "./app.js";
import { MemoryStore } from "./store/memory-store.js";

let app: FastifyInstance;
let sodium: Sodium;

beforeEach(async () => {
  sodium = await createWebSodium();
  app = buildApp({ store: new MemoryStore(), clock: { nowMs: () => 1e12 } });
  await app.ready();
});

afterEach(async () => {
  await app.close();
});

const injectFetch: RelayFetch = async (url, init) => {
  const response = await app.inject({
    method: init.method as "GET",
    url: url.replace("http://relay", ""),
    headers: init.headers,
    ...(init.body === undefined ? {} : { payload: init.body }),
  });
  return {
    status: response.statusCode,
    text: () => Promise.resolve(response.body),
  };
};

const clientFor = (backupId: string, authPrivateKey: Uint8Array) =>
  createBackupClient({
    baseUrl: "http://relay",
    fetch: injectFetch,
    sodium,
    sha256: webSha256,
    backupId,
    authPrivateKey,
  });

async function kindOf(promise: Promise<unknown>) {
  return promise.then(
    () => null,
    (e: unknown) => (e as { kind?: string }).kind,
  );
}

it("puts, gets, conflicts, rejects a foreign key and deletes a backup", async () => {
  const keys = deriveBackupKeys(sodium, generateRecoveryKey(sodium));
  const backupId = base64urlEncode(keys.backupId);
  const client = clientFor(backupId, keys.auth.privateKey);
  const sealed = sealBackup(sodium, keys, new Uint8Array([1, 2, 3]), 1);
  const ciphertext = Buffer.from(sealed.ciphertext).toString("base64");
  const first = {
    schemaVersion: 1,
    counter: 1,
    publicKey: base64urlEncode(keys.auth.publicKey),
    ciphertext,
  };

  expect(await client.putBackup(first)).toEqual({ counter: 1 });
  const got = await client.getBackup();
  expect(got.counter).toBe(1);
  expect(Buffer.from(got.ciphertext, "base64")).toEqual(
    Buffer.from(sealed.ciphertext),
  );

  expect(await kindOf(client.putBackup(first))).toBe("conflict");
  const second = { schemaVersion: 1, counter: 2, ciphertext };
  expect(await client.putBackup(second)).toEqual({ counter: 2 });

  const other = clientFor(backupId, sodium.signKeyPair().privateKey);
  expect(await kindOf(other.getBackup())).toBe("unauthorized");

  await client.deleteBackup();
  expect(await kindOf(client.getBackup())).toBe("notFound");
  await expect(client.deleteBackup()).resolves.toBeUndefined();
});
