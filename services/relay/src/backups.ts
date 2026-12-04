import { randomBytes } from "node:crypto";
import type { GetBackupResponse } from "@parapka/protocol";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { CHALLENGE_TTL_MS } from "./auth.js";
import {
  BACKUP_CHALLENGE_PREFIX,
  parseBackupId,
  checkBackupSignature,
} from "./backup-auth.js";
import type { ChallengeResponse } from "./devices.js";
import {
  CHALLENGE_LIMIT,
  CHALLENGE_WINDOW_MS,
  createIpRateLimiter,
} from "./ip-rate-limit.js";
import type { BackupRecord } from "./store/store.js";

type IdRequest = FastifyRequest<{ Params: { id: string } }>;

function randomId(bytes: number): string {
  return randomBytes(bytes).toString("base64url");
}

function issueChallenge(app: FastifyInstance): void {
  const limiter = createIpRateLimiter(
    app.relay.clock,
    CHALLENGE_LIMIT,
    CHALLENGE_WINDOW_MS,
  );
  app.post<{ Params: { id: string } }>(
    "/v1/backups/:id/challenges",
    { preHandler: limiter },
    async (request, reply) => {
      const id = parseBackupId(request.params.id);
      if (id === null) {
        return reply.code(400).send({ error: "invalid backupId" });
      }
      const challenge = {
        challengeId: randomId(16),
        deviceId: BACKUP_CHALLENGE_PREFIX + id,
        nonce: randomId(32),
        expiresAtMs: app.relay.clock.nowMs() + CHALLENGE_TTL_MS,
      };
      await app.relay.store.putChallenge(challenge);
      return reply.code(201).send({
        challengeId: challenge.challengeId,
        nonce: challenge.nonce,
        expiresAt: challenge.expiresAtMs,
      } satisfies ChallengeResponse);
    },
  );
}

/**
 * Answers 400, 404 or 401 when the request is not an authenticated one for an
 * existing backup and returns null; returns the backup otherwise.
 */
async function loadSignedBackup(
  request: IdRequest,
  reply: FastifyReply,
): Promise<BackupRecord | null> {
  const id = parseBackupId(request.params.id);
  if (id === null) {
    await reply.code(400).send({ error: "invalid backupId" });
    return null;
  }
  const backup = await request.server.relay.store.getBackup(id);
  const verified = await checkBackupSignature(
    request,
    id,
    backup?.publicKey ?? null,
  );
  if (backup === null) {
    await reply.code(404).send({ error: "unknown backup" });
    return null;
  }
  if (!verified) {
    await reply.code(401).send({ error: "unauthorized" });
    return null;
  }
  return backup;
}

type Limiter = ReturnType<typeof createIpRateLimiter>;

function readBackup(app: FastifyInstance, limiter: Limiter): void {
  app.get<{ Params: { id: string } }>(
    "/v1/backups/:id",
    { preHandler: limiter },
    async (request, reply) => {
      const backup = await loadSignedBackup(request, reply);
      if (backup === null) return reply;
      return reply.code(200).send({
        schemaVersion: backup.schemaVersion,
        counter: backup.counter,
        ciphertext: Buffer.from(backup.ciphertext).toString("base64"),
        updatedAt: backup.updatedAtMs,
      } satisfies GetBackupResponse);
    },
  );
}

function removeBackup(app: FastifyInstance, limiter: Limiter): void {
  app.delete<{ Params: { id: string } }>(
    "/v1/backups/:id",
    { preHandler: limiter },
    async (request, reply) => {
      const backup = await loadSignedBackup(request, reply);
      if (backup === null) return reply;
      await app.relay.store.deleteBackup(backup.backupId);
      return reply.code(200).send({});
    },
  );
}

/** Registers the backup challenge, read and delete routes. */
export function registerBackupRoutes(app: FastifyInstance): void {
  issueChallenge(app);
  const limiter = createIpRateLimiter(
    app.relay.clock,
    CHALLENGE_LIMIT,
    CHALLENGE_WINDOW_MS,
  );
  readBackup(app, limiter);
  removeBackup(app, limiter);
}
