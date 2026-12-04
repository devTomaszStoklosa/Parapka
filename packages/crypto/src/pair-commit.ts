import type { DevicePublicKeys } from "./device-keys.js";
import type { Sodium } from "./sodium.js";

export const PAIR_NONCE_LENGTH = 32;
export const PAIR_COMMIT_LENGTH = 32;

const DOMAIN = "parapka/pair-commit/v1\0";
const KEY_LENGTH = 32;

/** Random number that a phone contributes to the pairing safety code. */
export function generatePairNonce(sodium: Sodium): Uint8Array {
  return sodium.randomBytes(PAIR_NONCE_LENGTH);
}

/** Commitment of the accepting phone to its keys and nonce (spec 7.3). */
export function commitAcceptor(
  sodium: Sodium,
  keys: DevicePublicKeys,
  nonce: Uint8Array,
): Uint8Array {
  if (
    keys.signing.length !== KEY_LENGTH ||
    keys.agreement.length !== KEY_LENGTH
  ) {
    throw new Error("Invalid key length");
  }
  if (nonce.length !== PAIR_NONCE_LENGTH) {
    throw new Error("Invalid nonce length");
  }
  const domain = Uint8Array.from(DOMAIN, (char) => char.charCodeAt(0));
  const message = new Uint8Array(domain.length + 2 * KEY_LENGTH + nonce.length);
  message.set(domain, 0);
  message.set(keys.signing, domain.length);
  message.set(keys.agreement, domain.length + KEY_LENGTH);
  message.set(nonce, domain.length + 2 * KEY_LENGTH);
  return sodium.hash(PAIR_COMMIT_LENGTH, message);
}

function equalConstantTime(a: Uint8Array, b: Uint8Array): boolean {
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= (a[i] as number) ^ (b[i] as number);
  }
  return diff === 0;
}

/** Recomputes the commitment and compares all bytes without an early exit. */
export function verifyAcceptorCommit(
  sodium: Sodium,
  commit: Uint8Array,
  keys: DevicePublicKeys,
  nonce: Uint8Array,
): boolean {
  if (commit.length !== PAIR_COMMIT_LENGTH) return false;
  return equalConstantTime(commit, commitAcceptor(sodium, keys, nonce));
}
