import type { DevicePublicKeys } from "./device-keys.js";
import { PAIR_NONCE_LENGTH } from "./pair-commit.js";
import type { Sodium } from "./sodium.js";

const DOMAIN_V2 = "parapka/pair-safety-code/v2\0";
const KEY_LENGTH = 32;
const HASH_LENGTH = 16;
const REDUCED_BYTES = 8;
const MODULUS = 1_000_000;

/** Reduces the first 8 bytes (big endian) modulo 10^6 without BigInt; the bias is about 2^-44. */
function reduceToSixDigits(hash: Uint8Array): string {
  let r = 0;
  for (let i = 0; i < REDUCED_BYTES; i++) {
    r = (r * 256 + (hash[i] as number)) % MODULUS;
  }
  return r.toString().padStart(6, "0");
}

/**
 * One side of the pairing: its public keys and its nonce. A pair keeps the
 * signature within the lint limit of four parameters.
 */
export interface PairParty {
  readonly keys: DevicePublicKeys;
  readonly nonce: Uint8Array;
}

/**
 * Six-digit pairing safety code, version 2 (spec 7.3). The order is by role,
 * inviter first: both phones know their roles, so nothing is sorted. The
 * message is DOMAIN_V2 | inviter keys | acceptor keys | inviter nonce |
 * acceptor nonce.
 */
export function computeSafetyCodeV2(
  sodium: Sodium,
  inviter: PairParty,
  acceptor: PairParty,
): string {
  const keys = [
    inviter.keys.signing,
    inviter.keys.agreement,
    acceptor.keys.signing,
    acceptor.keys.agreement,
  ];
  if (keys.some((key) => key.length !== KEY_LENGTH)) {
    throw new Error("Invalid key length");
  }
  const nonces = [inviter.nonce, acceptor.nonce];
  if (nonces.some((nonce) => nonce.length !== PAIR_NONCE_LENGTH)) {
    throw new Error("Invalid nonce length");
  }
  const parts = [
    Uint8Array.from(DOMAIN_V2, (char) => char.charCodeAt(0)),
    ...keys,
    ...nonces,
  ];
  const message = new Uint8Array(
    parts.reduce((total, part) => total + part.length, 0),
  );
  let offset = 0;
  for (const part of parts) {
    message.set(part, offset);
    offset += part.length;
  }
  return reduceToSixDigits(sodium.hash(HASH_LENGTH, message));
}
