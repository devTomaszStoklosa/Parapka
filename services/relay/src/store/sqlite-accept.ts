import type { DatabaseSync } from "node:sqlite";
import type { Row } from "./sqlite-rows.js";
import type { AcceptResult, MailboxRecord } from "./store.js";

function one(db: DatabaseSync, sql: string, ...params: string[]): Row | null {
  return db.prepare(sql).get(...params) ?? null;
}

function changed(
  db: DatabaseSync,
  sql: string,
  ...params: (string | number | null)[]
): number {
  return Number(db.prepare(sql).run(...params).changes);
}

function isPaired(db: DatabaseSync, mailbox: MailboxRecord): boolean {
  const paired = one(
    db,
    "SELECT 1 AS ok FROM mailboxes WHERE closed_at_ms IS NULL AND (device_id_a IN (?, ?) OR device_id_b IN (?, ?))",
    mailbox.deviceIdA,
    mailbox.deviceIdB,
    mailbox.deviceIdA,
    mailbox.deviceIdB,
  );
  return paired !== null;
}

/** The transaction of `SqliteStore.acceptInvitation`. */
export function acceptInvitationTx(
  db: DatabaseSync,
  invitation: {
    readonly invitationId: string;
    readonly deviceId: string;
    readonly encryptedKeysB: string;
  },
  mailbox: MailboxRecord,
): AcceptResult {
  db.exec("BEGIN IMMEDIATE");
  try {
    const open = one(
      db,
      "SELECT 1 AS ok FROM invitations WHERE invitation_id = ? AND accepted_by_device_id IS NULL",
      invitation.invitationId,
    );
    if (open === null) {
      db.exec("ROLLBACK");
      return "used";
    }
    if (isPaired(db, mailbox)) {
      db.exec("ROLLBACK");
      return "paired";
    }
    const n = changed(
      db,
      "UPDATE invitations SET accepted_by_device_id = ?, encrypted_keys_b = ? WHERE invitation_id = ? AND accepted_by_device_id IS NULL",
      invitation.deviceId,
      invitation.encryptedKeysB,
      invitation.invitationId,
    );
    if (n > 0) {
      changed(
        db,
        "INSERT INTO mailboxes (pair_mailbox_id, device_id_a, device_id_b, created_at_ms) VALUES (?, ?, ?, ?)",
        mailbox.pairMailboxId,
        mailbox.deviceIdA,
        mailbox.deviceIdB,
        mailbox.createdAtMs,
      );
    }
    db.exec("COMMIT");
    return n > 0 ? "accepted" : "used";
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
