import { createHash, randomBytes } from "node:crypto";
import type {
  RegisterDeviceResponse,
  SetPushTokenRequest,
  SetPushTokenResponse,
} from "@parapka/protocol";
import type { FastifyInstance } from "fastify";
import { authenticate, CHALLENGE_TTL_MS, importPublicKey } from "./auth.js";
import {
  CHALLENGE_LIMIT,
  CHALLENGE_WINDOW_MS,
  createIpRateLimiter,
  REGISTER_LIMIT,
  REGISTER_WINDOW_MS,
} from "./ip-rate-limit.js";

export interface ChallengeResponse {
  readonly challengeId: string;
  /** 32 random bytes, base64url. */
  readonly nonce: string;
  readonly expiresAt: number;
}

function randomId(bytes: number): string {
  return randomBytes(bytes).toString("base64url");
}

/** The device id: the first 16 bytes of BLAKE2b-512 of the public key, so the device knows it in advance. */
function deviceIdOf(key: string): string {
  return createHash("blake2b512")
    .update(Buffer.from(key, "base64url"))
    .digest()
    .subarray(0, 16)
    .toString("base64url");
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function registerDevice(app: FastifyInstance): void {
  const limiter = createIpRateLimiter(
    app.relay.clock,
    REGISTER_LIMIT,
    REGISTER_WINDOW_MS,
  );
  app.post("/v1/devices", { preHandler: limiter }, async (request, reply) => {
    const body: unknown = request.body;
    const key = isObject(body) ? body["signingPublicKey"] : undefined;
    if (typeof key !== "string" || importPublicKey(key) === null) {
      return reply.code(400).send({ error: "invalid signingPublicKey" });
    }
    const { store, clock } = app.relay;
    const deviceId = deviceIdOf(key);
    // Idempotent: a known key keeps its row, and with it the push token.
    if ((await store.getDevice(deviceId)) === null) {
      await store.putDevice({
        deviceId,
        signingPublicKey: key,
        createdAtMs: clock.nowMs(),
      });
    }
    return reply.code(201).send({ deviceId } satisfies RegisterDeviceResponse);
  });
}

function issueChallenge(app: FastifyInstance): void {
  const limiter = createIpRateLimiter(
    app.relay.clock,
    CHALLENGE_LIMIT,
    CHALLENGE_WINDOW_MS,
  );
  app.post<{ Params: { id: string } }>(
    "/v1/devices/:id/challenges",
    { preHandler: limiter },
    async (request, reply) => {
      const { store, clock } = app.relay;
      const deviceId = request.params.id;
      if ((await store.getDevice(deviceId)) === null) {
        return reply.code(404).send({ error: "unknown device" });
      }
      const challenge = {
        challengeId: randomId(16),
        deviceId,
        nonce: randomId(32),
        expiresAtMs: clock.nowMs() + CHALLENGE_TTL_MS,
      };
      await store.putChallenge(challenge);
      return reply.code(201).send({
        challengeId: challenge.challengeId,
        nonce: challenge.nonce,
        expiresAt: challenge.expiresAtMs,
      } satisfies ChallengeResponse);
    },
  );
}

function setPushToken(app: FastifyInstance): void {
  app.put<{ Params: { id: string } }>(
    "/v1/devices/:id/push-token",
    { preHandler: authenticate },
    async (request, reply) => {
      if (request.deviceId !== request.params.id) {
        return reply.code(403).send({ error: "forbidden" });
      }
      const body: unknown = request.body;
      const platform = isObject(body) ? body["platform"] : undefined;
      const token = isObject(body) ? body["pushToken"] : undefined;
      if (
        (platform !== "apns" && platform !== "fcm") ||
        typeof token !== "string" ||
        token.length === 0
      ) {
        return reply.code(400).send({ error: "invalid body" });
      }
      const push: SetPushTokenRequest = { platform, pushToken: token };
      await app.relay.store.setPushToken(request.params.id, {
        platform: push.platform,
        token: push.pushToken,
      });
      return reply.code(200).send({} satisfies SetPushTokenResponse);
    },
  );
}

function removeDevice(app: FastifyInstance): void {
  app.delete<{ Params: { id: string } }>(
    "/v1/devices/:id",
    { preHandler: authenticate },
    async (request, reply) => {
      if (request.deviceId !== request.params.id) {
        return reply.code(403).send({ error: "forbidden" });
      }
      const { store } = app.relay;
      const mailbox = await store.findMailboxByDevice(request.params.id);
      if (mailbox !== null) await store.deleteMailbox(mailbox.pairMailboxId);
      await store.deleteDevice(request.params.id);
      // A connected partner may have no other reason to fetch again. Only
      // wake it after the deletion, so the fetch observes the missing pair.
      if (mailbox) await app.notifier.notifyRemoval(mailbox, request.params.id);
      return reply.code(204).send();
    },
  );
}

/** Registers the device, challenge, push-token and removal routes. */
export function registerDeviceRoutes(app: FastifyInstance): void {
  registerDevice(app);
  issueChallenge(app);
  setPushToken(app);
  removeDevice(app);
}
