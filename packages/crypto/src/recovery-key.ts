import type { Sodium } from "./sodium.js";

/** Length of the recovery key: 160 bits. */
export const RECOVERY_KEY_BYTES = 20;

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const KEY_CHARS = 32;
const CHECK_CHARS = 2;
const GROUP_SIZE = 4;
const CHECK_PREFIX = "parapka/recovery-key-check/v1";

function ascii(value: string): Uint8Array {
  return Uint8Array.from(value, (char) => char.charCodeAt(0));
}

/** Base32 Crockford, 5 bits per character from the most significant bit. */
function encodeBase32(bytes: Uint8Array): string {
  let result = "";
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      result += ALPHABET.charAt((buffer >> (bits - 5)) & 31);
      bits -= 5;
    }
    buffer &= (1 << bits) - 1;
  }
  return result;
}

function decodeBase32(text: string): Uint8Array {
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of text) {
    buffer = (buffer << 5) | ALPHABET.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bytes.push((buffer >> (bits - 8)) & 255);
      bits -= 8;
    }
    buffer &= (1 << bits) - 1;
  }
  return Uint8Array.from(bytes);
}

/** The first 10 bits of BLAKE2b-128 over the prefix and the key, as 2 characters. */
function checksum(sodium: Sodium, key: Uint8Array): string {
  const message = Uint8Array.from([...ascii(CHECK_PREFIX), ...key]);
  const digest = sodium.hash(16, message);
  return encodeBase32(digest.subarray(0, 2)).slice(0, CHECK_CHARS);
}

/** A fresh recovery key: 20 random bytes (160 bits); the person sees it once and keeps it. */
export function generateRecoveryKey(sodium: Sodium): Uint8Array {
  return sodium.randomBytes(RECOVERY_KEY_BYTES);
}

/** 34 characters in groups of 4 separated by `-`: the key, then the checksum. */
export function formatRecoveryKey(sodium: Sodium, key: Uint8Array): string {
  if (key.length !== RECOVERY_KEY_BYTES) {
    throw new Error("Invalid recovery key length");
  }
  const text = encodeBase32(key) + checksum(sodium, key);
  const groups: string[] = [];
  for (let i = 0; i < text.length; i += GROUP_SIZE) {
    groups.push(text.slice(i, i + GROUP_SIZE));
  }
  return groups.join("-");
}

/** Returns null for text that is not a valid recovery key; never throws. */
export function parseRecoveryKey(
  sodium: Sodium,
  text: string,
): Uint8Array | null {
  const normalized = text
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  if (normalized.length !== KEY_CHARS + CHECK_CHARS) {
    return null;
  }
  if (!/^[0-9A-HJKMNP-TV-Z]+$/.test(normalized)) {
    return null;
  }
  const key = decodeBase32(normalized.slice(0, KEY_CHARS));
  return normalized.slice(KEY_CHARS) === checksum(sodium, key) ? key : null;
}
