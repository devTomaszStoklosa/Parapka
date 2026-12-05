import type { BackupKeys } from "@parapka/crypto";

import type { LocalDatabase } from "../data/local-database";
import type { KeyStore } from "../platform/key-store";

/** The name in the `KeyStore`: only the derived keys, never the recovery key. */
export const BACKUP_KEYS = "backup/keys";
/** The keys of the old copy while its deletion on the relay is pending. */
export const BACKUP_PREVIOUS_KEYS = "backup/previous-keys";
export const BACKUP_STATE = "backup-state";
export const BACKUP_CONSENT = "backup-consent";
export const BACKUP_CONSENT_TEXT_VERSION = 1;

export type BackupFailure = "offline" | "too-large" | "rate-limited" | "failed";

export interface BackupState {
  counter: number;
  lastSuccessAtMs: number | null;
  lastAttemptAtMs: number | null;
  lastFailure: BackupFailure | null;
}

export const EMPTY_STATE: BackupState = {
  counter: 0,
  lastSuccessAtMs: null,
  lastAttemptAtMs: null,
  lastFailure: null,
};

export interface BackupConsentRecord {
  /** ISO time of the consent. */
  consentedAt: string;
  textVersion: number;
}

// backupId ‖ encryptionKey ‖ auth.privateKey ‖ auth.publicKey
const ID_END = 16;
const ENCRYPTION_END = ID_END + 32;
const PRIVATE_END = ENCRYPTION_END + 64;
const KEYS_BYTES = PRIVATE_END + 32;

async function load(keyStore: KeyStore, name: string) {
  const bytes = await keyStore.get(name);
  if (bytes?.length !== KEYS_BYTES) return null;
  const keys: BackupKeys = {
    backupId: bytes.slice(0, ID_END),
    encryptionKey: bytes.slice(ID_END, ENCRYPTION_END),
    auth: {
      privateKey: bytes.slice(ENCRYPTION_END, PRIVATE_END),
      publicKey: bytes.slice(PRIVATE_END),
    },
  };
  return keys;
}

const encode = (keys: BackupKeys): Uint8Array =>
  Uint8Array.from([
    ...keys.backupId,
    ...keys.encryptionKey,
    ...keys.auth.privateKey,
    ...keys.auth.publicKey,
  ]);

export function createBackupStore(deps: {
  database: LocalDatabase;
  keyStore: KeyStore;
}) {
  const { database, keyStore } = deps;
  return {
    keys: () => load(keyStore, BACKUP_KEYS),
    saveKeys: (keys: BackupKeys): Promise<void> =>
      keyStore.set(BACKUP_KEYS, encode(keys)),
    previousKeys: () => load(keyStore, BACKUP_PREVIOUS_KEYS),
    savePreviousKeys: (keys: BackupKeys): Promise<void> =>
      keyStore.set(BACKUP_PREVIOUS_KEYS, encode(keys)),
    clearPreviousKeys: (): Promise<void> =>
      keyStore.delete(BACKUP_PREVIOUS_KEYS),
    async state(): Promise<BackupState> {
      const record = await database.get(BACKUP_STATE, "state");
      return record === null ? EMPTY_STATE : (record as unknown as BackupState);
    },
    saveState: (state: BackupState): Promise<void> =>
      database.put(BACKUP_STATE, "state", { ...state }),
    async consent(): Promise<BackupConsentRecord | null> {
      return (await database.get(
        BACKUP_CONSENT,
        "current",
      )) as BackupConsentRecord | null;
    },
    saveConsent: (record: BackupConsentRecord): Promise<void> =>
      database.put(BACKUP_CONSENT, "current", { ...record }),
    async clear(): Promise<void> {
      await keyStore.delete(BACKUP_KEYS);
      await keyStore.delete(BACKUP_PREVIOUS_KEYS);
      await database.delete(BACKUP_STATE, "state");
      await database.delete(BACKUP_CONSENT, "current");
    },
  };
}

export type BackupStore = ReturnType<typeof createBackupStore>;
