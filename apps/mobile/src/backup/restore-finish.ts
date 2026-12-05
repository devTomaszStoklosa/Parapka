import type { Profile, PinDecision } from "../data/profile";
import { createProfileRepository } from "../data/profile-repository";
import type { FoundBackup } from "./restore-source";
import { RestoreError, restoreSnapshot, type RestoreDeps } from "./restore";

export interface FinishDeps {
  restore: RestoreDeps;
  adopt: (
    recoveryKey: Uint8Array,
    remote: { counter: number; updatedAt: number },
  ) => Promise<void>;
}

/**
 * Imports the found backup, then lets the backup service adopt it. `adopt` comes
 * last: after a failed import the runner must not overwrite the backup. A failed
 * `adopt` keeps the data; the person turns the backup on again in the settings.
 */
export async function finishRestore(
  deps: FinishDeps,
  found: FoundBackup,
  pinDecision: PinDecision,
): Promise<{ profile: Profile; adopted: boolean }> {
  await restoreSnapshot(deps.restore, found.snapshot, { pinDecision });
  let adopted = true;
  try {
    await deps.adopt(found.recoveryKey, {
      counter: found.counter,
      updatedAt: found.updatedAt,
    });
  } catch {
    adopted = false;
  }
  const profile = await createProfileRepository(deps.restore.database).get();
  if (profile === null) throw new RestoreError("failed");
  return { profile, adopted };
}
