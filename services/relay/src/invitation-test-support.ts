import { generateKeyPairSync, sign } from "node:crypto";
import type { FastifyInstance, LightMyRequestResponse } from "fastify";
import { beforeEach, expect } from "vitest";
import { buildApp } from "./app.js";
import { buildSignedText } from "./auth.js";
import { MemoryStore } from "./store/memory-store.js";

export const START = 1_700_000_000_000;

export interface TestDevice {
  deviceId: string;
  sign(text: string): string;
}

type Method = "GET" | "POST" | "PUT";
type Reply = Promise<LightMyRequestResponse>;

/** The app, store and signed-request helpers shared by the invitation tests. */
export interface InvitationHarness {
  readonly app: FastifyInstance;
  readonly store: MemoryStore;
  readonly setNow: (ms: number) => void;
  readonly now: () => number;
  readonly register: () => Promise<TestDevice>;
  readonly call: (
    device: TestDevice,
    method: Method,
    url: string,
    options?: { body?: unknown; signed?: boolean },
  ) => Reply;
  readonly invite: (device: TestDevice) => Promise<string>;
  readonly accept: (
    device: TestDevice,
    id: string,
    encryptedKeys?: string,
    commit?: string,
  ) => Reply;
}

async function registerDevice(app: FastifyInstance): Promise<TestDevice> {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const publicB64 = publicKey
    .export({ format: "der", type: "spki" })
    .subarray(-32)
    .toString("base64url");
  const response = await app.inject({
    method: "POST",
    url: "/v1/devices",
    headers: { "content-type": "application/json" },
    payload: JSON.stringify({ signingPublicKey: publicB64 }),
  });
  return {
    deviceId: response.json<{ deviceId: string }>().deviceId,
    sign: (text) =>
      sign(null, Buffer.from(text), privateKey).toString("base64url"),
  };
}

/** Sends a request signed by `device`; `signed` false omits the signature. */
async function signedCall(
  { app, device }: { app: FastifyInstance; device: TestDevice },
  method: Method,
  url: string,
  options: { body?: unknown; signed?: boolean } = {},
) {
  const { body, signed = true } = options;
  const sent = (
    await app.inject({
      method: "POST",
      url: `/v1/devices/${device.deviceId}/challenges`,
    })
  ).json<{ challengeId: string; nonce: string }>();
  const payload = body === undefined ? undefined : JSON.stringify(body);
  const text = buildSignedText({
    method,
    url,
    challengeId: sent.challengeId,
    nonce: sent.nonce,
    body: Buffer.from(payload ?? ""),
  });
  return app.inject({
    method,
    url,
    headers: {
      ...(payload === undefined ? {} : { "content-type": "application/json" }),
      "x-device-id": device.deviceId,
      "x-challenge-id": sent.challengeId,
      ...(signed ? { "x-signature": device.sign(text) } : {}),
    },
    payload,
  });
}

/**
 * Builds a fresh app and store before each test; call it at the top of a test
 * file and use the returned object in the tests.
 */
export function createInvitationHarness(): InvitationHarness {
  const state = {
    now: START,
    store: new MemoryStore(),
    app: undefined as unknown as FastifyInstance,
  };
  const harness: InvitationHarness = {
    get app(): FastifyInstance {
      return state.app;
    },
    get store() {
      return state.store;
    },
    setNow: (ms) => {
      state.now = ms;
    },
    now: () => state.now,
    register: () => registerDevice(state.app),
    call: (device, method, url, options) =>
      signedCall({ app: state.app, device }, method, url, options),
    invite: async (device) => {
      const response = await harness.call(device, "POST", "/v1/invitations");
      expect(response.statusCode).toBe(201);
      return response.json<{ invitationId: string }>().invitationId;
    },
    accept: (device, id, encryptedKeys = "SEALED", commit) =>
      harness.call(device, "POST", `/v1/invitations/${id}/accept`, {
        body: { encryptedKeys, ...(commit === undefined ? {} : { commit }) },
      }),
  };
  beforeEach(() => {
    state.now = START;
    state.store = new MemoryStore();
    state.app = buildApp({
      store: state.store,
      clock: { nowMs: () => state.now },
    });
  });
  return harness;
}
