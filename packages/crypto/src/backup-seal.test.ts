import { beforeAll, describe, expect, it } from "vitest";
import { deriveBackupKeys } from "./backup-keys.js";
import {
  BACKUP_BLOCK_BYTES,
  BACKUP_MAX_BYTES,
  BACKUP_NONCE_BYTES,
  BACKUP_SCHEMA_VERSION,
  BACKUP_TAG_BYTES,
  backupAdditionalData,
  openBackup,
  sealBackup,
} from "./backup-seal.js";
import type { SealedBackup } from "./backup-seal.js";
import { createTestSodium } from "./sodium-test.js";
import type { Sodium } from "./sodium.js";

let sodium: Sodium;

beforeAll(async () => {
  sodium = await createTestSodium();
});

const sequence = Uint8Array.from({ length: 20 }, (_, i) => i);
const COUNTER = 7;

function keys() {
  return deriveBackupKeys(sodium, sequence);
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function sampleData(length: number): Uint8Array {
  return Uint8Array.from({ length }, (_, i) => (i * 7 + 1) % 256);
}

/** Builds a sealed backup around a hand-made plaintext. */
function sealPlain(plain: Uint8Array): SealedBackup {
  const { backupId, encryptionKey } = keys();
  const nonce = sodium.randomBytes(BACKUP_NONCE_BYTES);
  const encrypted = sodium.aeadEncrypt(
    plain,
    backupAdditionalData(backupId, BACKUP_SCHEMA_VERSION, COUNTER),
    nonce,
    encryptionKey,
  );
  const ciphertext = new Uint8Array(nonce.length + encrypted.length);
  ciphertext.set(nonce);
  ciphertext.set(encrypted, nonce.length);
  return { schemaVersion: BACKUP_SCHEMA_VERSION, counter: COUNTER, ciphertext };
}

const PLAIN_BYTES = BACKUP_BLOCK_BYTES - BACKUP_NONCE_BYTES - BACKUP_TAG_BYTES;

describe("constants", () => {
  it("have the specified values", () => {
    expect(BACKUP_SCHEMA_VERSION).toBe(1);
    expect(BACKUP_BLOCK_BYTES).toBe(65_536);
    expect(BACKUP_MAX_BYTES).toBe(4_194_304);
    expect(BACKUP_NONCE_BYTES).toBe(24);
    expect(BACKUP_TAG_BYTES).toBe(16);
  });
});

describe("backupAdditionalData", () => {
  it("lays out id, version and counter in 26 bytes", () => {
    const backupId = Uint8Array.from({ length: 16 }, (_, i) => i + 1);
    const data = backupAdditionalData(backupId, 1, 258);
    expect(data).toHaveLength(26);
    expect(toHex(data)).toBe(
      "0102030405060708090a0b0c0d0e0f10" + "0001" + "0000000000000102",
    );
  });

  it("writes counters above 32 bits as two words", () => {
    const data = backupAdditionalData(new Uint8Array(16), 0, 2 ** 32 + 5);
    expect(toHex(data.subarray(18))).toBe("0000000100000005");
    const max = backupAdditionalData(
      new Uint8Array(16),
      65_535,
      Number.MAX_SAFE_INTEGER,
    );
    expect(toHex(max.subarray(16))).toBe("ffff001fffffffffffff");
  });

  it("rejects a wrong backup id length", () => {
    expect(() => backupAdditionalData(new Uint8Array(15), 1, 1)).toThrow();
    expect(() => backupAdditionalData(new Uint8Array(17), 1, 1)).toThrow();
  });

  it.each([-1, 65_536, 1.5])("rejects schema version %s", (version) => {
    expect(() =>
      backupAdditionalData(new Uint8Array(16), version, 1),
    ).toThrow();
  });

  it.each([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, Number.NaN])(
    "rejects counter %s",
    (counter) => {
      expect(() =>
        backupAdditionalData(new Uint8Array(16), 1, counter),
      ).toThrow();
    },
  );
});

describe("sealBackup and openBackup", () => {
  it.each([
    [0, 1],
    [1, 1],
    [1000, 1],
    [65_491, 1],
    [65_492, 1],
    [65_493, 2],
    [4_194_260, 64],
  ])("round-trips %s bytes in %s block(s)", (length, blocks) => {
    const data = sampleData(length);
    const sealed = sealBackup(sodium, keys(), data, COUNTER);
    expect(sealed.schemaVersion).toBe(1);
    expect(sealed.counter).toBe(COUNTER);
    expect(sealed.ciphertext.length).toBe(blocks * BACKUP_BLOCK_BYTES);
    const opened = openBackup(sodium, keys(), sealed);
    // toEqual is too slow on 4 MiB arrays
    expect(Buffer.from(opened).equals(data)).toBe(true);
  });

  it("rejects data above 4 MiB", () => {
    expect(() =>
      sealBackup(sodium, keys(), new Uint8Array(4_194_261), COUNTER),
    ).toThrow("Backup too large");
  });

  it("rejects an invalid counter", () => {
    expect(() => sealBackup(sodium, keys(), new Uint8Array(1), 0)).toThrow();
  });

  it("uses a new nonce for every seal", () => {
    const data = sampleData(10);
    const a = sealBackup(sodium, keys(), data, COUNTER);
    const b = sealBackup(sodium, keys(), data, COUNTER);
    expect(a.ciphertext).not.toEqual(b.ciphertext);
  });
});

describe("openBackup rejects", () => {
  const sealed = () => sealBackup(sodium, keys(), sampleData(100), COUNTER);

  it("another backup id", () => {
    const other = { ...keys(), backupId: new Uint8Array(16) };
    expect(() => openBackup(sodium, other, sealed())).toThrow();
  });

  it("another encryption key", () => {
    const other = { ...keys(), encryptionKey: new Uint8Array(32) };
    expect(() => openBackup(sodium, other, sealed())).toThrow();
  });

  it("another schema version", () => {
    expect(() =>
      openBackup(sodium, keys(), { ...sealed(), schemaVersion: 2 }),
    ).toThrow();
  });

  it("another counter", () => {
    expect(() =>
      openBackup(sodium, keys(), { ...sealed(), counter: COUNTER + 1 }),
    ).toThrow();
  });

  it.each([0, 30, 5000, BACKUP_BLOCK_BYTES - 1])(
    "a changed ciphertext byte %s",
    (index) => {
      const value = sealed();
      const ciphertext = value.ciphertext.slice();
      ciphertext[index] = (ciphertext[index] ?? 0) ^ 1;
      expect(() =>
        openBackup(sodium, keys(), { ...value, ciphertext }),
      ).toThrow();
    },
  );

  it.each([0, 65_535, BACKUP_MAX_BYTES + BACKUP_BLOCK_BYTES])(
    "a ciphertext of %s bytes",
    (length) => {
      const value = { ...sealed(), ciphertext: new Uint8Array(length) };
      expect(() => openBackup(sodium, keys(), value)).toThrow();
    },
  );

  it("non-zero padding", () => {
    const plain = new Uint8Array(PLAIN_BYTES);
    new DataView(plain.buffer).setUint32(0, 3);
    plain[PLAIN_BYTES - 1] = 1;
    expect(() => openBackup(sodium, keys(), sealPlain(plain))).toThrow();
  });

  it("a stored length beyond the plaintext", () => {
    const plain = new Uint8Array(PLAIN_BYTES);
    new DataView(plain.buffer).setUint32(0, PLAIN_BYTES - 3);
    expect(() => openBackup(sodium, keys(), sealPlain(plain))).toThrow();
  });

  it("accepts a hand-made backup with zero padding", () => {
    const plain = new Uint8Array(PLAIN_BYTES);
    new DataView(plain.buffer).setUint32(0, 2);
    plain.set([9, 8], 4);
    expect(openBackup(sodium, keys(), sealPlain(plain))).toEqual(
      Uint8Array.from([9, 8]),
    );
  });
});
