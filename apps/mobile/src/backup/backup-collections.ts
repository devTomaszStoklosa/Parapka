import { ACTIVITY_LOG } from "../research/activity-log";

const SYNCED = "kept as a private copy, shared again only by the person";

/**
 * The collections that go into the backup (FR-REC-03). The test of
 * completeness fails for a collection that is neither here nor in
 * `NOT_BACKED_UP`.
 */
export const BACKED_UP: Record<string, string> = {
  profile: "the own profile of the onboarding",
  "checkin-own": "the own answers of the check-ins",
  "cycle-settings": "the own cycle settings",
  "period-logs": "the own period entries",
  "wellbeing-entries": "the own wellbeing entries",
  "hint-feedback": "the own answers of the survey on the hints",
  "hint-reactions": "the own reactions to the hints",
  "notification-settings": "the own settings of the notifications",
  [ACTIVITY_LOG]: "the days on which the app was opened",
  "backup-consent": "the consent comes back with the data (FR-REC-03)",
  chores: SYNCED,
  "chore-completions": SYNCED,
  "mental-load-items": SYNCED,
  "carrier-changes": SYNCED,
};

/** The synced collections: their records go into the backup as private. */
export const SYNCED_BACKED_UP: readonly string[] = [
  "chores",
  "chore-completions",
  "mental-load-items",
  "carrier-changes",
];

const PAIR = "concerns the pair, starts anew with each pairing";
const FROM_PARTNER = "data of the partner, not of this person";
const SECRET = "keys or secrets of the pairing, never backed up";
const TECHNICAL = "technical state of the app, not data of the person";

/** The collections that stay out of the backup, with the reason. */
export const NOT_BACKED_UP: Record<string, string> = {
  "handover-requests": PAIR,
  "couple-settings": "the shared schedule of the pair",
  "cycle-hints": "hints for the partner, made again by the app",
  consent: "sharing consents start anew with each pairing (FR-PAIR-08)",
  "cycle-hints-received": FROM_PARTNER,
  "partner-profile": FROM_PARTNER,
  "checkin-revealed": FROM_PARTNER,
  "checkin-sealed": FROM_PARTNER,
  "sync-profile": FROM_PARTNER,
  identity: "the device goes into the backup apart, as `device`",
  lock: "hash and salt of the PIN",
  pair: "mailbox id of the pair and public keys of the partner",
  "checkin-keys": SECRET,
  "share-private": TECHNICAL,
  "dump-offer": TECHNICAL,
  "pair-closing": TECHNICAL,
  "pair-disconnect": TECHNICAL,
  "hint-withdrawal": TECHNICAL,
  "checkin-withdrawal": TECHNICAL,
  "sync-pause": TECHNICAL,
  "sync-outbox": TECHNICAL,
  "sync-applied": TECHNICAL,
  "sync-errors": TECHNICAL,
  "sync-held": TECHNICAL,
  "sync-state": TECHNICAL,
  hlc: TECHNICAL,
  "notification-watch": TECHNICAL,
  "notifications-delivered": TECHNICAL,
  "notifications-queue": TECHNICAL,
  meta: TECHNICAL,
  "schema-version": TECHNICAL,
  recovery: TECHNICAL,
  "backup-state": TECHNICAL,
  "backup-nudge": TECHNICAL,
};

export const BACKED_UP_COLLECTIONS = Object.keys(BACKED_UP);
export const NOT_BACKED_UP_COLLECTIONS = Object.keys(NOT_BACKED_UP);
