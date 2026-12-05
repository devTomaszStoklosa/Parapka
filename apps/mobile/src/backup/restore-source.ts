import {
  deriveBackupKeys,
  openBackup,
  parseRecoveryKey,
  type BackupKeys,
  type Sodium,
} from "@parapka/crypto";

import type { BackupClient } from "../net/backup-client";
import { RelayError } from "../net/relay-error";
import { base64Decode } from "../sync/base64";
import { parseSnapshot, type Snapshot } from "./snapshot";

export type LookupError =
  "invalid-key" | "not-found" | "offline" | "damaged" | "failed";

export interface FoundBackup {
  recoveryKey: Uint8Array;
  snapshot: Snapshot;
  counter: number;
  updatedAt: number;
}

export type Lookup =
  { ok: true; backup: FoundBackup } | { ok: false; error: LookupError };

export interface LookupDeps {
  sodium: Sodium;
  client: (keys: BackupKeys) => Pick<BackupClient, "getBackup">;
}

const failure = (error: LookupError): Lookup => ({ ok: false, error });

function relayFailure(error: unknown): LookupError {
  if (!(error instanceof RelayError)) return "failed";
  if (error.kind === "notFound") return "not-found";
  return error.kind === "network" ? "offline" : "failed";
}

/**
 * Finds the backup of the typed recovery key and opens it. A bad key never
 * reaches the network; the key is not stored or logged.
 */
export async function lookupBackup(
  deps: LookupDeps,
  text: string,
): Promise<Lookup> {
  const recoveryKey = parseRecoveryKey(deps.sodium, text);
  if (recoveryKey === null) return failure("invalid-key");
  const keys = deriveBackupKeys(deps.sodium, recoveryKey);
  let remote;
  try {
    remote = await deps.client(keys).getBackup();
  } catch (error) {
    return failure(relayFailure(error));
  }
  try {
    const snapshot = parseSnapshot(
      openBackup(deps.sodium, keys, {
        schemaVersion: remote.schemaVersion,
        counter: remote.counter,
        ciphertext: base64Decode(remote.ciphertext),
      }),
    );
    if (!snapshot.collections.profile?.some((record) => record.id === "me")) {
      return failure("damaged");
    }
    return {
      ok: true,
      backup: {
        recoveryKey,
        snapshot,
        counter: remote.counter,
        updatedAt: remote.updatedAt,
      },
    };
  } catch {
    return failure("damaged");
  }
}
