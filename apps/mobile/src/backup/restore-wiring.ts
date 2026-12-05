import type { PinDecision } from "../data/profile";
import { wireChores } from "../chores/wiring";
import type { Platform } from "../platform/context";
import { finishRestore } from "./restore-finish";
import { lookupBackup, type FoundBackup } from "./restore-source";
import { createBackupClientFor, wireBackup } from "./wiring";

/** The logic of "I have a backup": find it by the key, then finish the restore. */
export function wireRestore(platform: Platform) {
  const { database, keyStore, clock, sodium } = platform;
  const deps = {
    restore: {
      database,
      keyStore,
      clock,
      identity: wireChores(platform).identity,
    },
    adopt: wireBackup(platform).adopt,
  };
  return {
    lookup: (text: string) =>
      lookupBackup(
        { sodium, client: (keys) => createBackupClientFor(platform, keys) },
        text,
      ),
    finish: (found: FoundBackup, pinDecision: PinDecision) =>
      finishRestore(deps, found, pinDecision),
  };
}
