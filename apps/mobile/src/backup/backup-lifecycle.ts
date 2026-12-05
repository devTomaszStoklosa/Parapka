import { deriveBackupKeys, type BackupKeys } from "@parapka/crypto";

import { RelayError } from "../net/relay-error";
import type { BackupStore } from "./backup-store";
import {
  attempt,
  type BackupResult,
  type BackupServiceDeps,
} from "./backup-transfer";

/** Turns the backup off: the copies go from the relay first, then the local data. */
export async function disable(
  deps: BackupServiceDeps,
  store: BackupStore,
): Promise<"done" | "offline" | "failed"> {
  const all = [await store.keys(), await store.previousKeys()];
  try {
    for (const keys of all) await deleteCopy(deps, keys);
  } catch (error) {
    return outcomeOf(error);
  }
  await store.clear();
  return "done";
}

async function deleteCopy(deps: BackupServiceDeps, keys: BackupKeys | null) {
  if (keys !== null) await deps.client(keys).deleteBackup();
}

function outcomeOf(error: unknown): "offline" | "failed" {
  return error instanceof RelayError && error.kind === "network"
    ? "offline"
    : "failed";
}

function sameBackup(a: BackupKeys, b: BackupKeys | null): boolean {
  return b !== null && a.backupId.every((byte, i) => byte === b.backupId[i]);
}

/** Deletes the old copy left by `rotate`; a failure stays for the next try. */
export async function finishDeletion(
  deps: BackupServiceDeps,
  store: BackupStore,
): Promise<"done" | "offline" | "failed"> {
  const previous = await store.previousKeys();
  if (previous === null) return "done";
  try {
    // The same copy is still the current one: only the leftover keys go.
    if (!sameBackup(previous, await store.keys())) {
      await deleteCopy(deps, previous);
    }
    await store.clearPreviousKeys();
    return "done";
  } catch (error) {
    return outcomeOf(error);
  }
}

/** Moves the backup to the keys of a new recovery key; the new copy comes first. */
export async function rotate(
  deps: BackupServiceDeps,
  store: BackupStore,
  newKey: Uint8Array,
): Promise<BackupResult> {
  const old = await store.keys();
  if (old === null) return "failed";
  const pending = await finishDeletion(deps, store);
  if (pending !== "done") return pending;
  const keys = deriveBackupKeys(deps.sodium, newKey);
  if (sameBackup(keys, old)) return "failed";
  const result = await attempt(deps, keys, deps.client(keys), 1);
  if (result !== "done") return result === "conflict" ? "failed" : result;
  const now = deps.clock.nowMs();
  await store.savePreviousKeys(old);
  await store.saveState({
    counter: 1,
    lastSuccessAtMs: now,
    lastAttemptAtMs: now,
    lastFailure: null,
  });
  await store.saveKeys(keys);
  await finishDeletion(deps, store);
  return "done";
}

/** `backupNow`, `disable` and `rotate` run one after another. */
export function createQueue() {
  let queue: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const next = queue.then(task);
    queue = next.catch(() => undefined);
    return next;
  };
}
