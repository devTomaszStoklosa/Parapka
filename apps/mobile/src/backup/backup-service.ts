import { deriveBackupKeys, type BackupKeys } from "@parapka/crypto";

import {
  BACKUP_CONSENT_TEXT_VERSION,
  EMPTY_STATE,
  createBackupStore,
  type BackupConsentRecord,
} from "./backup-store";
import {
  createQueue,
  disable,
  finishDeletion,
  rotate,
} from "./backup-lifecycle";
import {
  attempt,
  failureOf,
  type BackupResult,
  type BackupServiceDeps,
} from "./backup-transfer";

export type { BackupResult, BackupServiceDeps };

export const BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const RETRY_AFTER_FAILURE_MS = 15 * 60 * 1000;
/** After this long without a success the settings screen warns. */
export const STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

const elapsed = (now: number, since: number | null, span: number) =>
  since === null || now - since >= span;

type Store = ReturnType<typeof createBackupStore>;

async function perform(
  deps: BackupServiceDeps,
  store: Store,
  keys: BackupKeys,
): Promise<BackupResult> {
  const client = deps.client(keys);
  let state = await store.state();
  let counter = state.counter + 1;
  let result = await attempt(deps, keys, client, counter);
  if (result === "conflict") {
    try {
      state = { ...state, counter: (await client.getBackup()).counter };
      await store.saveState(state);
      counter = state.counter + 1;
      result = await attempt(deps, keys, client, counter);
    } catch (error) {
      result = failureOf(error);
    }
  }
  const now = deps.clock.nowMs();
  if (result === "done") {
    await store.saveState({
      counter,
      lastSuccessAtMs: now,
      lastAttemptAtMs: now,
      lastFailure: null,
    });
    return "done";
  }
  const failure = result === "conflict" ? "failed" : result;
  await store.saveState({
    ...state,
    lastAttemptAtMs: now,
    lastFailure: failure,
  });
  return failure;
}

type Remote = { counter: number; updatedAt: number };

const consentOf = (nowMs: number): BackupConsentRecord => ({
  consentedAt: new Date(nowMs).toISOString(),
  textVersion: BACKUP_CONSENT_TEXT_VERSION,
});

/** For a phone after the restore: the keys and the state of the relay, not the consent. */
async function adopt(
  deps: BackupServiceDeps,
  store: Store,
  recoveryKey: Uint8Array,
  remote: Remote,
): Promise<void> {
  const keys = deriveBackupKeys(deps.sodium, recoveryKey);
  await store.saveState({
    counter: remote.counter,
    lastSuccessAtMs: remote.updatedAt,
    lastAttemptAtMs: remote.updatedAt,
    lastFailure: null,
  });
  await store.saveKeys(keys);
}

async function statusOf(store: Store) {
  return {
    enabled: (await store.keys()) !== null,
    pendingDeletion: (await store.previousKeys()) !== null,
    consent: await store.consent(),
    ...(await store.state()),
  };
}

export function createBackupService(deps: BackupServiceDeps) {
  const { sodium, clock } = deps;
  const store = createBackupStore(deps);
  let running: Promise<BackupResult> | null = null;
  const exclusive = createQueue();

  function backupNow(): Promise<BackupResult> {
    running ??= exclusive(async () => {
      try {
        const keys = await store.keys();
        return keys === null ? "failed" : await perform(deps, store, keys);
      } finally {
        running = null;
      }
    });
    return running;
  }

  return {
    status: () => statusOf(store),
    async enable(recoveryKey: Uint8Array): Promise<BackupResult> {
      if ((await store.keys()) !== null) return "failed";
      const keys = deriveBackupKeys(sodium, recoveryKey);
      await store.saveConsent(consentOf(clock.nowMs()));
      await store.saveState(EMPTY_STATE);
      await store.saveKeys(keys);
      return backupNow();
    },
    backupNow,
    disable: () => exclusive(() => disable(deps, store)),
    rotate: (newKey: Uint8Array) =>
      exclusive(() => rotate(deps, store, newKey)),
    async runIfDue(): Promise<BackupResult | "skipped"> {
      await exclusive(() => finishDeletion(deps, store));
      if ((await store.keys()) === null) return "skipped";
      const state = await store.state();
      const now = clock.nowMs();
      const due =
        elapsed(now, state.lastSuccessAtMs, BACKUP_INTERVAL_MS) &&
        elapsed(now, state.lastAttemptAtMs, RETRY_AFTER_FAILURE_MS);
      return due ? backupNow() : "skipped";
    },
    adopt: (recoveryKey: Uint8Array, remote: Remote) =>
      adopt(deps, store, recoveryKey, remote),
  };
}

export type BackupService = ReturnType<typeof createBackupService>;
