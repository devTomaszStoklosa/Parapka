import { randomBytes } from "node:crypto";
import type { GetBackupResponse } from "@parapka/protocol";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { CHALLENGE_TTL_MS, importPublicKey } from "./auth.js";
import {
  BACKUP_CHALLENGE_PREFIX,
  parseBackupId,
  checkBackupSignature,
} from "./backup-auth.js";
import type { ChallengeResponse } from "./devices.js";
import {
  BACKUP_CREATE_LIMIT,
  BACKUP_CREATE_WINDOW_MS,
  CHALLENGE_LIMIT,
  CHALLENGE_WINDOW_MS,
  createIpRateLimiter,
} from "./ip-rate-limit.js";
import type { BackupRecord, PutBackupResult } from "./store/store.js";

/** Backups the relay keeps at most when `maxBackups` is not given. */
export const DEFAULT_MAX_BACKUPS = 2000;

/**
 * Body limit of `PUT /v1/backups/:id`: a 4 MiB backup is 5 592 408 base64
 * characters. The limit of the route overrides the default 1 MiB.
 */
export const BACKUP_BODY_LIMIT = 5_600_000;

const MAX_CIPHERTEXT_BYTES = 4 * 1024 * 1024;
const CIPHERTEXT_BLOCK_BYTES = 64 * 1024;
const MAX_SCHEMA_VERSION = 65_535;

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

interface BackupBody {
  readonly schemaVersion: number;
  readonly counter: number;
  readonly ciphertext: Uint8Array;
}

function isIntegerIn(value: unknown, min: number, max: number): boolean {
  return (
    Number.isSafeInteger(value) &&
    (value as number) >= min &&
    (value as number) <= max
  );
}

/**
 * Checks the fields of a write. The size is checked before the block
 * multiple: a body over 4 MiB that is a multiple of 64 KiB exceeds the body
 * limit of the route, so only this order keeps the "too large" answer reachable.
 */
function parseBackupBody(body: unknown): BackupBody | "invalid" | "too large" {
  const { schemaVersion, counter, ciphertext } = (body ?? {}) as Record<
    string,
    unknown
  >;
  if (
    !isIntegerIn(schemaVersion, 1, MAX_SCHEMA_VERSION) ||
    !isIntegerIn(counter, 1, Number.MAX_SAFE_INTEGER) ||
    typeof ciphertext !== "string"
  ) {
    return "invalid";
  }
  const bytes = Buffer.from(ciphertext, "base64");
  if (bytes.toString("base64") !== ciphertext) return "invalid";
  if (bytes.length > MAX_CIPHERTEXT_BYTES) return "too large";
  if (bytes.length === 0 || bytes.length % CIPHERTEXT_BLOCK_BYTES !== 0) {
    return "invalid";
  }
  return {
    schemaVersion: schemaVersion as number,
    counter: counter as number,
    ciphertext: bytes,
  };
}

/** The key that signs a write: of the stored backup, else the one in the body. */
function writeKey(existing: BackupRecord | null, body: unknown): string | null {
  if (existing !== null) return existing.publicKey;
  const sent = (body as { publicKey?: unknown } | undefined)?.publicKey;
  return typeof sent === "string" && importPublicKey(sent) !== null
    ? sent
    : null;
}

function answerBody(
  reply: FastifyReply,
  parsed: BackupBody | "invalid" | "too large",
): FastifyReply | null {
  if (parsed === "too large") {
    return reply.code(413).send({ error: "backup too large" });
  }
  if (parsed === "invalid") {
    return reply.code(400).send({ error: "invalid body" });
  }
  return null;
}

function answerPut(
  reply: FastifyReply,
  result: PutBackupResult,
  counter: number,
): FastifyReply {
  if (result === "stale") {
    return reply.code(409).send({ error: "counter too low" });
  }
  if (result === "full") {
    return reply.code(429).send({ error: "too many requests" });
  }
  return reply.code(200).send({ counter });
}

function writeBackup(app: FastifyInstance): void {
  const createLimiter = createIpRateLimiter(
    app.relay.clock,
    BACKUP_CREATE_LIMIT,
    BACKUP_CREATE_WINDOW_MS,
  );
  app.put<{ Params: { id: string } }>(
    "/v1/backups/:id",
    { bodyLimit: BACKUP_BODY_LIMIT },
    async (request, reply) => {
      const id = parseBackupId(request.params.id);
      if (id === null) {
        return reply.code(400).send({ error: "invalid backupId" });
      }
      const { store, clock } = app.relay;
      const existing = await store.getBackup(id);
      const publicKey = writeKey(existing, request.body);
      if (publicKey === null) {
        return reply.code(400).send({ error: "invalid publicKey" });
      }
      if (!(await checkBackupSignature(request, id, publicKey))) {
        return reply.code(401).send({ error: "unauthorized" });
      }
      const parsed = parseBackupBody(request.body);
      const rejected = answerBody(reply, parsed);
      if (rejected !== null || typeof parsed === "string") return rejected;
      if (existing === null) {
        // The limiter answers 429 itself; `await` flattens the thenable FastifyReply to void, so check the reply.
        await createLimiter(request, reply);
        if (reply.sent) return reply;
      }
      const now = clock.nowMs();
      const result = await store.putBackup(
        {
          ...parsed,
          backupId: id,
          publicKey,
          createdAtMs: now,
          updatedAtMs: now,
        },
        app.relay.maxBackups ?? DEFAULT_MAX_BACKUPS,
      );
      return answerPut(reply, result, parsed.counter);
    },
  );
}

/** Registers the backup challenge, read, write and delete routes. */
export function registerBackupRoutes(app: FastifyInstance): void {
  issueChallenge(app);
  const limiter = createIpRateLimiter(
    app.relay.clock,
    CHALLENGE_LIMIT,
    CHALLENGE_WINDOW_MS,
  );
  readBackup(app, limiter);
  removeBackup(app, limiter);
  writeBackup(app);
}
