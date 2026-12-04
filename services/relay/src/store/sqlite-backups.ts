import type { DatabaseSync } from "node:sqlite";
import type { Row } from "./sqlite-rows.js";
import type { BackupRecord, PutBackupResult, RelayStore } from "./store.js";

type BackupStore = Pick<
  RelayStore,
  "getBackup" | "putBackup" | "deleteBackup" | "deleteBackupsUpdatedBefore"
>;

function toBackup(row: Row): BackupRecord {
  const blob = row["ciphertext"] as Uint8Array;
  return {
    backupId: String(row["backup_id"]),
    publicKey: String(row["public_key"]),
    schemaVersion: Number(row["schema_version"]),
    counter: Number(row["counter"]),
    ciphertext: new Uint8Array(blob),
    createdAtMs: Number(row["created_at_ms"]),
    updatedAtMs: Number(row["updated_at_ms"]),
  };
}

function find(db: DatabaseSync, backupId: string): BackupRecord | null {
  const row = db
    .prepare("SELECT * FROM backups WHERE backup_id = ?")
    .get(backupId);
  return row === undefined ? null : toBackup(row);
}

function write(
  db: DatabaseSync,
  backup: BackupRecord,
  maxBackups: number,
): PutBackupResult {
  const existing = find(db, backup.backupId);
  if (existing !== null) {
    if (backup.counter <= existing.counter) return "stale";
    db.prepare(
      "UPDATE backups SET schema_version = ?, counter = ?, ciphertext = ?, updated_at_ms = ? WHERE backup_id = ?",
    ).run(
      backup.schemaVersion,
      backup.counter,
      backup.ciphertext,
      backup.updatedAtMs,
      backup.backupId,
    );
    return "stored";
  }
  const count = db.prepare("SELECT COUNT(*) AS n FROM backups").get();
  if (Number(count?.["n"]) >= maxBackups) return "full";
  db.prepare(
    "INSERT INTO backups (backup_id, public_key, schema_version, counter, ciphertext, created_at_ms, updated_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).run(
    backup.backupId,
    backup.publicKey,
    backup.schemaVersion,
    backup.counter,
    backup.ciphertext,
    backup.createdAtMs,
    backup.updatedAtMs,
  );
  return "stored";
}

function changes(db: DatabaseSync, sql: string, param: string | number) {
  return Number(db.prepare(sql).run(param).changes);
}

/** Backups on `node:sqlite`; `putBackup` runs in one immediate transaction. */
export function createSqliteBackups(db: DatabaseSync): BackupStore {
  return {
    getBackup: (backupId) => Promise.resolve(find(db, backupId)),
    putBackup: (backup, maxBackups) => {
      db.exec("BEGIN IMMEDIATE");
      let committed = false;
      try {
        const result = write(db, backup, maxBackups);
        db.exec("COMMIT");
        committed = true;
        return Promise.resolve(result);
      } finally {
        if (!committed) db.exec("ROLLBACK");
      }
    },
    deleteBackup: (backupId) =>
      Promise.resolve(
        changes(db, "DELETE FROM backups WHERE backup_id = ?", backupId) > 0,
      ),
    deleteBackupsUpdatedBefore: (cutoffMs) =>
      Promise.resolve(
        changes(db, "DELETE FROM backups WHERE updated_at_ms <= ?", cutoffMs),
      ),
  };
}
