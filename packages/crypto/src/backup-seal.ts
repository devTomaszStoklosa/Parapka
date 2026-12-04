import type { BackupKeys } from "./backup-keys.js";
import type { Sodium } from "./sodium.js";

export const BACKUP_SCHEMA_VERSION = 1;
export const BACKUP_BLOCK_BYTES = 65_536;
export const BACKUP_MAX_BYTES = 4_194_304;
export const BACKUP_NONCE_BYTES = 24;
export const BACKUP_TAG_BYTES = 16;

const BACKUP_ID_BYTES = 16;
const LENGTH_BYTES = 4;
const MAX_SCHEMA_VERSION = 0xffff;
const WORD = 0x1_0000_0000;

/** An encrypted backup: `ciphertext` is `nonce ‖ AEAD ciphertext with tag`. */
export interface SealedBackup {
  readonly schemaVersion: number;
  readonly counter: number;
  readonly ciphertext: Uint8Array;
}

/**
 * Additional data of a backup: `backupId` (16 B) ‖ schemaVersion as uint16 BE ‖
 * counter as uint64 BE. The counter is an integer from 1 to MAX_SAFE_INTEGER.
 */
export function backupAdditionalData(
  backupId: Uint8Array,
  schemaVersion: number,
  counter: number,
): Uint8Array {
  if (backupId.length !== BACKUP_ID_BYTES) {
    throw new Error("Invalid backup id length");
  }
  if (
    !Number.isInteger(schemaVersion) ||
    schemaVersion < 0 ||
    schemaVersion > MAX_SCHEMA_VERSION
  ) {
    throw new Error("Invalid backup schema version");
  }
  if (
    !Number.isInteger(counter) ||
    counter < 1 ||
    counter > Number.MAX_SAFE_INTEGER
  ) {
    throw new Error("Invalid backup counter");
  }
  const result = new Uint8Array(BACKUP_ID_BYTES + 10);
  result.set(backupId);
  const view = new DataView(result.buffer);
  view.setUint16(BACKUP_ID_BYTES, schemaVersion);
  view.setUint32(BACKUP_ID_BYTES + 2, Math.floor(counter / WORD));
  view.setUint32(BACKUP_ID_BYTES + 6, counter >>> 0);
  return result;
}

type SealKeys = Pick<BackupKeys, "backupId" | "encryptionKey">;

/**
 * Seals backup data. The plaintext is `uint32 BE length ‖ data ‖ zeros`, padded so
 * that the whole `ciphertext` field is a multiple of 64 KiB. Throws
 * `Backup too large` when it would exceed 4 MiB.
 */
export function sealBackup(
  sodium: Sodium,
  keys: SealKeys,
  data: Uint8Array,
  counter: number,
): SealedBackup {
  const overhead = LENGTH_BYTES + BACKUP_NONCE_BYTES + BACKUP_TAG_BYTES;
  if (overhead + data.length > BACKUP_MAX_BYTES) {
    throw new Error("Backup too large");
  }
  const additionalData = backupAdditionalData(
    keys.backupId,
    BACKUP_SCHEMA_VERSION,
    counter,
  );
  const blocks = Math.ceil((overhead + data.length) / BACKUP_BLOCK_BYTES);
  const plain = new Uint8Array(
    blocks * BACKUP_BLOCK_BYTES - BACKUP_NONCE_BYTES - BACKUP_TAG_BYTES,
  );
  new DataView(plain.buffer).setUint32(0, data.length);
  plain.set(data, LENGTH_BYTES);
  const nonce = sodium.randomBytes(BACKUP_NONCE_BYTES);
  const encrypted = sodium.aeadEncrypt(
    plain,
    additionalData,
    nonce,
    keys.encryptionKey,
  );
  const ciphertext = new Uint8Array(nonce.length + encrypted.length);
  ciphertext.set(nonce);
  ciphertext.set(encrypted, nonce.length);
  return { schemaVersion: BACKUP_SCHEMA_VERSION, counter, ciphertext };
}

/**
 * Opens a sealed backup and returns exactly the sealed data. Throws on a wrong
 * schema version, a wrong ciphertext length, a failed decryption (wrong key or
 * changed data), a stored length beyond the plaintext or non-zero padding.
 */
export function openBackup(
  sodium: Sodium,
  keys: SealKeys,
  sealed: SealedBackup,
): Uint8Array {
  const { ciphertext } = sealed;
  if (sealed.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    throw new Error("Unsupported backup schema version");
  }
  if (
    ciphertext.length === 0 ||
    ciphertext.length > BACKUP_MAX_BYTES ||
    ciphertext.length % BACKUP_BLOCK_BYTES !== 0
  ) {
    throw new Error("Invalid backup length");
  }
  const additionalData = backupAdditionalData(
    keys.backupId,
    sealed.schemaVersion,
    sealed.counter,
  );
  const plain = sodium.aeadDecrypt(
    ciphertext.subarray(BACKUP_NONCE_BYTES),
    additionalData,
    ciphertext.subarray(0, BACKUP_NONCE_BYTES),
    keys.encryptionKey,
  );
  const length = new DataView(
    plain.buffer,
    plain.byteOffset,
    plain.byteLength,
  ).getUint32(0);
  if (length > plain.length - LENGTH_BYTES) {
    throw new Error("Invalid backup data length");
  }
  if (plain.subarray(LENGTH_BYTES + length).some((byte) => byte !== 0)) {
    throw new Error("Invalid backup padding");
  }
  return plain.slice(LENGTH_BYTES, LENGTH_BYTES + length);
}
