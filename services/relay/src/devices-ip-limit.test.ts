import { generateKeyPairSync } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { describe, expect, it } from "vitest";
import { buildApp } from "./app.js";
import {
  CHALLENGE_LIMIT,
  REGISTER_LIMIT,
  REGISTER_WINDOW_MS,
} from "./ip-rate-limit.js";
import { MemoryStore } from "./store/memory-store.js";

const START = 1_700_000_000_000;

function setup(trustProxy: boolean): {
  app: FastifyInstance;
  advance: (ms: number) => void;
} {
  let now = START;
  const app = buildApp({
    store: new MemoryStore(),
    clock: { nowMs: () => now },
    trustProxy,
  });
  return {
    app,
    advance: (ms) => {
      now += ms;
    },
  };
}

function publicKey(): string {
  return generateKeyPairSync("ed25519")
    .publicKey.export({ format: "der", type: "spki" })
    .subarray(-32)
    .toString("base64url");
}

async function register(
  app: FastifyInstance,
  headers: Record<string, string> = {},
  remoteAddress?: string,
): Promise<{ status: number; deviceId?: string }> {
  const response = await app.inject({
    method: "POST",
    url: "/v1/devices",
    headers: { "content-type": "application/json", ...headers },
    payload: JSON.stringify({ signingPublicKey: publicKey() }),
    ...(remoteAddress === undefined ? {} : { remoteAddress }),
  });
  const body = response.json<{ deviceId?: string }>();
  return { status: response.statusCode, deviceId: body.deviceId };
}

function challenge(
  app: FastifyInstance,
  deviceId: string,
  ip: string,
): Promise<number> {
  return app
    .inject({
      method: "POST",
      url: `/v1/devices/${deviceId}/challenges`,
      headers: { "x-forwarded-for": ip },
    })
    .then((response) => response.statusCode);
}

describe("IP rate limits of the unauthenticated routes", () => {
  it("limits registrations per IP and resets after the window", async () => {
    const { app, advance } = setup(true);
    const headers = { "x-forwarded-for": "10.0.0.1" };
    for (let i = 0; i < REGISTER_LIMIT; i++) {
      expect((await register(app, headers)).status).toBe(201);
    }
    expect((await register(app, headers)).status).toBe(429);
    expect(
      (await register(app, { "x-forwarded-for": "10.0.0.2" })).status,
    ).toBe(201);
    advance(REGISTER_WINDOW_MS);
    expect((await register(app, headers)).status).toBe(201);
  });

  it("limits challenge requests per IP", async () => {
    const { app } = setup(true);
    const { deviceId } = await register(app, { "x-forwarded-for": "10.0.0.9" });
    for (let i = 0; i < CHALLENGE_LIMIT; i++) {
      expect(await challenge(app, deviceId as string, "10.0.0.1")).toBe(201);
    }
    expect(await challenge(app, deviceId as string, "10.0.0.1")).toBe(429);
    expect(await challenge(app, deviceId as string, "10.0.0.2")).toBe(201);
  });

  it("ignores x-forwarded-for without trustProxy", async () => {
    const { app } = setup(false);
    for (let i = 0; i < REGISTER_LIMIT; i++) {
      const headers = { "x-forwarded-for": `10.0.0.${String(i)}` };
      expect((await register(app, headers, "192.168.0.1")).status).toBe(201);
    }
    const headers = { "x-forwarded-for": "10.9.9.9" };
    expect((await register(app, headers, "192.168.0.1")).status).toBe(429);
    expect((await register(app, headers, "192.168.0.2")).status).toBe(201);
  });
});
