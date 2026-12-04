import type { FastifyRequest } from "fastify";
import { buildSignedText, decodeBase64Url, verifySignature } from "./auth.js";

/** Challenges of a backup carry this prefix followed by the backup id. */
export const BACKUP_CHALLENGE_PREFIX = "backup:";

const BACKUP_ID_LENGTH = 16;

/** The backup id when it is canonical unpadded base64url of 16 bytes; null otherwise. */
export function parseBackupId(text: string): string | null {
  return decodeBase64Url(text, BACKUP_ID_LENGTH) === null ? null : text;
}

function header(request: FastifyRequest, name: string): string | null {
  const value = request.headers[name];
  return typeof value === "string" && value.length > 0 ? value : null;
}

/**
 * Checks that the request is signed with the backup key. The challenge of the
 * request is consumed even when the check fails or there is no key (a backup
 * that does not exist).
 */
export async function checkBackupSignature(
  request: FastifyRequest,
  backupId: string,
  publicKey: string | null,
): Promise<boolean> {
  const { store, clock } = request.server.relay;
  const challengeId = header(request, "x-challenge-id");
  const signature = header(request, "x-signature");
  if (challengeId === null) return false;
  const challenge = await store.takeChallenge(challengeId);
  if (
    publicKey === null ||
    signature === null ||
    challenge === null ||
    challenge.deviceId !== BACKUP_CHALLENGE_PREFIX + backupId ||
    challenge.expiresAtMs <= clock.nowMs()
  ) {
    return false;
  }
  const text = buildSignedText({
    method: request.method,
    url: request.url,
    challengeId,
    nonce: challenge.nonce,
    body: request.rawBody ?? new Uint8Array(),
  });
  return verifySignature(publicKey, text, signature);
}
