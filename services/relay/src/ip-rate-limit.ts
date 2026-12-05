import type { Clock } from "@parapka/domain";
import type { FastifyReply, FastifyRequest } from "fastify";

/** Registrations one IP address may send per window. */
export const REGISTER_LIMIT = 30;

/** Window of the registration limit: one hour. */
export const REGISTER_WINDOW_MS = 60 * 60 * 1000;

/** Challenge requests one IP address may send per window (several phones may share a NAT). */
export const CHALLENGE_LIMIT = 600;

/** Window of the challenge limit: one minute. */
export const CHALLENGE_WINDOW_MS = 60 * 1000;

/** New backups one IP address may create per window; writes to an existing backup do not count. */
export const BACKUP_CREATE_LIMIT = 10;

/** Window of the backup creation limit: one day. */
export const BACKUP_CREATE_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Pre-handler that limits the requests per IP address before authentication,
 * in fixed windows counted by the clock; the excess gets 429. The counters
 * live only in memory: the address is never stored, logged or sent anywhere.
 */
export function createIpRateLimiter(
  clock: Clock,
  limit: number,
  windowMs: number,
): (
  request: FastifyRequest,
  reply: FastifyReply,
) => Promise<FastifyReply | undefined> {
  let window = -1;
  let counts = new Map<string, number>();
  return async (request, reply) => {
    const current = Math.floor(clock.nowMs() / windowMs);
    if (current !== window) {
      // A new window forgets the old counts, so the map does not grow.
      window = current;
      counts = new Map();
    }
    const count = (counts.get(request.ip) ?? 0) + 1;
    counts.set(request.ip, count);
    if (count > limit) {
      return reply.code(429).send({ error: "too many requests" });
    }
    return undefined;
  };
}
