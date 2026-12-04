import { beforeAll, describe, expect, it } from "vitest";
import {
  RECOVERY_KEY_BYTES,
  formatRecoveryKey,
  generateRecoveryKey,
  parseRecoveryKey,
} from "./recovery-key.js";
import type { Sodium } from "./sodium.js";
import { createTestSodium } from "./sodium-test.js";

let sodium: Sodium;

beforeAll(async () => {
  sodium = await createTestSodium();
});

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const sequence = Uint8Array.from({ length: 20 }, (_, i) => i);
const SEQUENCE_TEXT = "000G-40R4-0M30-E209-185G-R38E-1W81-24GK-KP";

/** Independent bit-by-bit Base32 Crockford encoder. */
function base32(bytes: Uint8Array): string {
  const bits = Array.from(bytes, (b) => b.toString(2).padStart(8, "0")).join(
    "",
  );
  let out = "";
  for (let i = 0; i < bits.length; i += 5) {
    out += ALPHABET.charAt(parseInt(bits.slice(i, i + 5), 2));
  }
  return out;
}

function changeChar(text: string, index: number): string {
  const next = text[index] === "0" ? "1" : "0";
  return text.slice(0, index) + next + text.slice(index + 1);
}

describe("recovery key", () => {
  it("generates 20 bytes", () => {
    expect(generateRecoveryKey(sodium)).toHaveLength(RECOVERY_KEY_BYTES);
  });

  it("survives format and parse for 20 random keys", () => {
    for (let i = 0; i < 20; i += 1) {
      const key = generateRecoveryKey(sodium);
      expect(parseRecoveryKey(sodium, formatRecoveryKey(sodium, key))).toEqual(
        key,
      );
    }
  });

  it("formats 34 characters in groups of four", () => {
    const text = formatRecoveryKey(sodium, generateRecoveryKey(sodium));
    expect(text).toMatch(/^([0-9A-Z]{4}-){8}[0-9A-Z]{2}$/);
    expect(text.replace(/-/g, "")).toHaveLength(34);
  });

  it("throws when formatting a key of the wrong length", () => {
    expect(() => formatRecoveryKey(sodium, new Uint8Array(19))).toThrow();
  });

  it("matches the known vector for bytes 0..19", () => {
    const text = formatRecoveryKey(sodium, sequence);
    expect(text.replace(/-/g, "").slice(0, 32)).toBe(base32(sequence));
    expect(text).toBe(SEQUENCE_TEXT);
  });

  it("accepts lower case, spaces and look-alike characters", () => {
    const text = formatRecoveryKey(sodium, sequence);
    expect(parseRecoveryKey(sodium, text.toLowerCase())).toEqual(sequence);
    expect(parseRecoveryKey(sodium, text.replace(/-/g, " "))).toEqual(sequence);
    expect(
      parseRecoveryKey(sodium, text.replace(/0/g, "O").replace(/1/g, "l")),
    ).toEqual(sequence);
    expect(parseRecoveryKey(sodium, text.replace(/1/g, "I"))).toEqual(sequence);
  });

  it("returns null for invalid input", () => {
    const text = formatRecoveryKey(sodium, sequence);
    expect(parseRecoveryKey(sodium, "")).toBeNull();
    expect(parseRecoveryKey(sodium, text.slice(0, -1))).toBeNull();
    expect(parseRecoveryKey(sodium, `${text}0`)).toBeNull();
    expect(parseRecoveryKey(sodium, `U${text.slice(1)}`)).toBeNull();
    expect(parseRecoveryKey(sodium, changeChar(text, 7))).toBeNull();
    expect(
      parseRecoveryKey(sodium, changeChar(text, text.length - 1)),
    ).toBeNull();
  });
});
