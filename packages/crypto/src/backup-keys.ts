import { RECOVERY_KEY_BYTES } from "./recovery-key.js";
import type { KeyPair, Sodium } from "./sodium.js";

const MASTER_PREFIX = "parapka/recovery-master/v1";
const CONTEXT = "recovery";

/** What the recovery key stands for: the backup address, its key and its auth pair. */
export interface BackupKeys {
  readonly backupId: Uint8Array;
  readonly encryptionKey: Uint8Array;
  readonly auth: KeyPair;
}

export function deriveBackupKeys(
  sodium: Sodium,
  recoveryKey: Uint8Array,
): BackupKeys {
  if (recoveryKey.length !== RECOVERY_KEY_BYTES) {
    throw new Error("Invalid recovery key length");
  }
  const prefix = Uint8Array.from(MASTER_PREFIX, (char) => char.charCodeAt(0));
  const master = sodium.hash(32, Uint8Array.from([...prefix, ...recoveryKey]));
  const derive = (length: number, id: number) =>
    sodium.kdfDeriveFromKey(length, id, CONTEXT, master);
  return {
    backupId: derive(16, 1),
    encryptionKey: derive(32, 2),
    auth: sodium.signKeyPairFromSeed(derive(32, 3)),
  };
}
