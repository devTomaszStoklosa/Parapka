import {
  base64urlEncode,
  deriveBackupKeys,
  sealBackup,
  type BackupKeys,
  type Sodium,
} from "@parapka/crypto";
import type { Clock } from "@parapka/domain";

import type { LocalDatabase } from "../data/local-database";
import type { BackupClient } from "../net/backup-client";
import { RelayError } from "../net/relay-error";
import type { KeyStore } from "../platform/key-store";
import { base64Encode } from "../sync/base64";
import {
  BACKUP_CONSENT_TEXT_VERSION,
  EMPTY_STATE,
  createBackupStore,
  type BackupConsentRecord,
  type BackupFailure,
  type BackupState,
} from "./backup-store";

export const BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const RETRY_AFTER_FAILURE_MS = 15 * 60 * 1000;
/** After this long without a success the settings screen warns. */
export const STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

export type BackupResult = "done" | BackupFailure;

export interface BackupServiceDeps {
  database: LocalDatabase;
  keyStore: KeyStore;
  sodium: Sodium;
  clock: Pick<Clock, "nowMs">;
  snapshot: () => Promise<Uint8Array>;
  client: (keys: BackupKeys) => BackupClient;
}

const FAILURES: Partial<Record<string, BackupFailure>> = {
  network: "offline",
  tooLarge: "too-large",
  rateLimited: "rate-limited",
};

const elapsed = (now: number, since: number | null, span: number) =>
  since === null || now - since >= span;

function failureOf(error: unknown): BackupFailure | "conflict" {
  if (error instanceof RelayError) {
    return error.kind === "conflict"
      ? "conflict"
      : (FAILURES[error.kind] ?? "failed");
  }
  return (error as Error | undefined)?.message === "Backup too large"
    ? "too-large"
    : "failed";
}

type Store = ReturnType<typeof createBackupStore>;

/** One try; `"conflict"` means the relay holds a counter not lower. */
async function attempt(
  deps: BackupServiceDeps,
  keys: BackupKeys,
  client: BackupClient,
  counter: number,
): Promise<BackupResult | "conflict"> {
  try {
    const sealed = sealBackup(
      deps.sodium,
      keys,
      await deps.snapshot(),
      counter,
    );
    await client.putBackup({
      schemaVersion: sealed.schemaVersion,
      counter: sealed.counter,
      publicKey: base64urlEncode(keys.auth.publicKey),
      ciphertext: base64Encode(sealed.ciphertext),
    });
    return "done";
  } catch (error) {
    return failureOf(error);
  }
}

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

export function createBackupService(deps: BackupServiceDeps) {
  const { sodium, clock } = deps;
  const store = createBackupStore(deps);
  let running: Promise<BackupResult> | null = null;

  function backupNow(): Promise<BackupResult> {
    running ??= (async () => {
      try {
        const keys = await store.keys();
        return keys === null ? "failed" : await perform(deps, store, keys);
      } finally {
        running = null;
      }
    })();
    return running;
  }

  return {
    async status(): Promise<
      { enabled: boolean; consent: BackupConsentRecord | null } & BackupState
    > {
      return {
        enabled: (await store.keys()) !== null,
        consent: await store.consent(),
        ...(await store.state()),
      };
    },
    async enable(recoveryKey: Uint8Array): Promise<BackupResult> {
      if ((await store.keys()) !== null) return "failed";
      const keys = deriveBackupKeys(sodium, recoveryKey);
      await store.saveConsent(consentOf(clock.nowMs()));
      await store.saveState(EMPTY_STATE);
      await store.saveKeys(keys);
      return backupNow();
    },
    backupNow,
    async runIfDue(): Promise<BackupResult | "skipped"> {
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
