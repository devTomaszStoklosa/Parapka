import { beforeAll, describe, expect, it } from "vitest";
import { deriveBackupKeys } from "./backup-keys.js";
import type { Sodium } from "./sodium.js";
import { createTestSodium } from "./sodium-test.js";

let sodium: Sodium;

beforeAll(async () => {
  sodium = await createTestSodium();
});

const sequence = Uint8Array.from({ length: 20 }, (_, i) => i);

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

describe("deriveBackupKeys", () => {
  it("is deterministic", () => {
    const first = deriveBackupKeys(sodium, sequence);
    const second = deriveBackupKeys(sodium, sequence);
    expect(second).toEqual(first);
  });

  it("gives keys of the expected lengths", () => {
    const keys = deriveBackupKeys(sodium, sequence);
    expect(keys.backupId).toHaveLength(16);
    expect(keys.encryptionKey).toHaveLength(32);
    expect(keys.auth.publicKey).toHaveLength(32);
    expect(keys.auth.privateKey).toHaveLength(64);
  });

  it("changes everything when one bit of the key changes", () => {
    const other = Uint8Array.from(sequence);
    other[0] = (other[0] ?? 0) ^ 1;
    const a = deriveBackupKeys(sodium, sequence);
    const b = deriveBackupKeys(sodium, other);
    expect(b.backupId).not.toEqual(a.backupId);
    expect(b.encryptionKey).not.toEqual(a.encryptionKey);
    expect(b.auth.publicKey).not.toEqual(a.auth.publicKey);
  });

  it("gives different values for the three purposes", () => {
    const keys = deriveBackupKeys(sodium, sequence);
    const values = [keys.backupId, keys.encryptionKey, keys.auth.publicKey];
    expect(new Set(values.map(toHex)).size).toBe(3);
  });

  it("gives an auth pair that signs and verifies", () => {
    const { auth } = deriveBackupKeys(sodium, sequence);
    const message = Uint8Array.of(1, 2, 3);
    const signature = sodium.sign(message, auth.privateKey);
    expect(sodium.verify(signature, message, auth.publicKey)).toBe(true);
  });

  it("throws for a key of the wrong size", () => {
    expect(() => deriveBackupKeys(sodium, new Uint8Array(19))).toThrow();
  });

  it("matches the known vector for bytes 0..19", () => {
    const keys = deriveBackupKeys(sodium, sequence);
    expect(toHex(keys.backupId)).toBe("d216cf1cb15193756a057ac396b2f819");
    expect(toHex(keys.encryptionKey)).toBe(
      "48d76b5a04bbe1b9ac2f4c128f3dbc2ec1fc39822bca5aa86f43c999e7eb3084",
    );
  });
});
