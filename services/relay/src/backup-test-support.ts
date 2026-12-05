import { generateKeyPairSync, sign } from "node:crypto";
import type { FastifyInstance, LightMyRequestResponse } from "fastify";
import { beforeEach } from "vitest";
import { buildApp } from "./app.js";
import { buildSignedText } from "./auth.js";
import { MemoryStore } from "./store/memory-store.js";

export const T0 = 1_700_000_000_000;

export interface BackupKey {
  /** Base64url, 32 bytes. */
  readonly publicKey: string;
  sign(text: string): string;
}

export interface BackupChallenge {
  readonly challengeId: string;
  readonly nonce: string;
}

export interface SignedCallOptions {
  readonly signed?: boolean;
  /** A challenge fetched earlier; by default a new one is fetched. */
  readonly challenge?: BackupChallenge;
  /** What is signed when it differs from what is sent. */
  readonly signedAs?: { method?: string; url?: string };
}

type Method = "GET" | "DELETE";

export interface BackupHarness {
  readonly app: FastifyInstance;
  readonly store: MemoryStore;
  readonly setNow: (ms: number) => void;
  readonly newBackupKey: () => BackupKey;
  /** The backup id of a key: the first 16 bytes of its public key. */
  readonly backupIdOf: (key: BackupKey) => string;
  readonly challenge: (backupId: string) => Promise<BackupChallenge>;
  readonly signedCall: (
    key: BackupKey,
    method: Method,
    backupId: string,
    options?: SignedCallOptions,
  ) => Promise<LightMyRequestResponse>;
}

function newKey(): BackupKey {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return {
    publicKey: publicKey
      .export({ format: "der", type: "spki" })
      .subarray(-32)
      .toString("base64url"),
    sign: (text) =>
      sign(null, Buffer.from(text), privateKey).toString("base64url"),
  };
}

async function fetchChallenge(
  app: FastifyInstance,
  backupId: string,
): Promise<BackupChallenge> {
  const response = await app.inject({
    method: "POST",
    url: `/v1/backups/${backupId}/challenges`,
  });
  return response.json<BackupChallenge>();
}

async function send(
  app: FastifyInstance,
  key: BackupKey,
  request: { method: Method; backupId: string },
  options: SignedCallOptions,
): Promise<LightMyRequestResponse> {
  const { method, backupId } = request;
  const { signed = true, signedAs = {} } = options;
  const url = `/v1/backups/${backupId}`;
  const given = options.challenge ?? (await fetchChallenge(app, backupId));
  const text = buildSignedText({
    method: signedAs.method ?? method,
    url: signedAs.url ?? url,
    challengeId: given.challengeId,
    nonce: given.nonce,
    body: new Uint8Array(),
  });
  return app.inject({
    method,
    url,
    headers: {
      "x-challenge-id": given.challengeId,
      ...(signed ? { "x-signature": key.sign(text) } : {}),
    },
  });
}

/**
 * Builds a fresh app and store before each test; call it at the top of a test
 * file and use the returned object in the tests.
 */
export function createBackupHarness(): BackupHarness {
  const state = {
    now: T0,
    store: new MemoryStore(),
    app: undefined as unknown as FastifyInstance,
  };
  beforeEach(() => {
    state.now = T0;
    state.store = new MemoryStore();
    state.app = buildApp({
      store: state.store,
      clock: { nowMs: () => state.now },
    });
  });
  return {
    get app() {
      return state.app;
    },
    get store() {
      return state.store;
    },
    setNow: (ms) => {
      state.now = ms;
    },
    newBackupKey: newKey,
    backupIdOf: (key) =>
      Buffer.from(key.publicKey, "base64url")
        .subarray(0, 16)
        .toString("base64url"),
    challenge: (backupId) => fetchChallenge(state.app, backupId),
    signedCall: (key, method, backupId, options = {}) =>
      send(state.app, key, { method, backupId }, options),
  };
}

/** An app that trusts the proxy header, so a test can choose the client IP. */
export function buildProxiedApp(): FastifyInstance {
  return buildApp({
    store: new MemoryStore(),
    clock: { nowMs: () => T0 },
    trustProxy: true,
  });
}

/** Sends an unsigned request from the given IP and returns the status. */
export async function statusFromIp(
  app: FastifyInstance,
  request: { method: "GET" | "DELETE" | "POST"; url: string },
  ip: string,
): Promise<number> {
  const response = await app.inject({
    ...request,
    headers: { "x-forwarded-for": ip },
  });
  return response.statusCode;
}
