import {
  base64urlEncode,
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
import type { BackupFailure } from "./backup-store";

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

export function failureOf(error: unknown): BackupFailure | "conflict" {
  if (error instanceof RelayError) {
    return error.kind === "conflict"
      ? "conflict"
      : (FAILURES[error.kind] ?? "failed");
  }
  return (error as Error | undefined)?.message === "Backup too large"
    ? "too-large"
    : "failed";
}

/** One try; `"conflict"` means the relay holds a counter not lower. */
export async function attempt(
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
