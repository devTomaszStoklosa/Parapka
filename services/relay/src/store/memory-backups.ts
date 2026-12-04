import type { BackupRecord, RelayStore } from "./store.js";

type BackupStore = Pick<
  RelayStore,
  "getBackup" | "putBackup" | "deleteBackup" | "deleteBackupsUpdatedBefore"
>;

function copy(backup: BackupRecord): BackupRecord {
  return { ...backup, ciphertext: new Uint8Array(backup.ciphertext) };
}

/** Backups in memory; the ciphertext is copied on write and on read. */
export function createMemoryBackups(): BackupStore {
  const backups = new Map<string, BackupRecord>();
  return {
    getBackup: (backupId) => {
      const backup = backups.get(backupId);
      return Promise.resolve(backup === undefined ? null : copy(backup));
    },
    putBackup: (backup, maxBackups) => {
      const existing = backups.get(backup.backupId);
      if (existing === undefined && backups.size >= maxBackups) {
        return Promise.resolve("full");
      }
      if (existing !== undefined && backup.counter <= existing.counter) {
        return Promise.resolve("stale");
      }
      backups.set(
        backup.backupId,
        copy({
          ...backup,
          publicKey: existing?.publicKey ?? backup.publicKey,
          createdAtMs: existing?.createdAtMs ?? backup.createdAtMs,
        }),
      );
      return Promise.resolve("stored");
    },
    deleteBackup: (backupId) => Promise.resolve(backups.delete(backupId)),
    deleteBackupsUpdatedBefore: (cutoffMs) => {
      let deleted = 0;
      for (const [id, backup] of backups) {
        if (backup.updatedAtMs <= cutoffMs) {
          backups.delete(id);
          deleted += 1;
        }
      }
      return Promise.resolve(deleted);
    },
  };
}
