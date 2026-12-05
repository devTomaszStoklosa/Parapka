import type { LocalDatabase } from "../data/local-database";

export const BACKUP_NUDGE = "backup-nudge";

/** Remembers that the person chose "not now" on the backup nudge. */
export function createNudgeStore(database: LocalDatabase) {
  return {
    async dismissed(): Promise<boolean> {
      return (await database.get(BACKUP_NUDGE, "state")) !== null;
    },
    dismiss: (): Promise<void> =>
      database.put(BACKUP_NUDGE, "state", { dismissed: true }),
  };
}
