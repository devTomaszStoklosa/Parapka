import {
  deriveBackupKeys,
  type BackupKeys,
  type Sodium,
} from "@parapka/crypto";
import type { PutBackupRequest } from "@parapka/protocol";

import { createMemoryDatabase } from "../data/memory-database";
import type { BackupClient } from "../net/backup-client";
import { RelayError, type RelayErrorKind } from "../net/relay-error";
import { createMemoryKeyStore } from "../platform/memory-key-store";
import { createWebSodium } from "../platform/web-sodium";
import { createBackupService } from "./backup-service";

export const NOW = Date.UTC(2026, 4, 1, 12, 0, 0);
export const RECOVERY_KEY = Uint8Array.from({ length: 20 }, (_, i) => i + 1);
export const SNAPSHOT = new TextEncoder().encode('{"hello":"backup"}');

let sodium: Sodium | undefined;
export async function sodiumOf(): Promise<Sodium> {
  sodium ??= await createWebSodium();
  return sodium;
}

export async function keysOf(): Promise<BackupKeys> {
  return deriveBackupKeys(await sodiumOf(), RECOVERY_KEY);
}

/** Memory storage that records the key names and the collections written. */
function spiedStorage() {
  const database = createMemoryDatabase();
  const keyStore = createMemoryKeyStore();
  const keyNames = new Set<string>();
  const collections = new Set<string>();
  const putRecord = database.put.bind(database);
  const setKey = keyStore.set.bind(keyStore);
  database.put = (collection, id, value) => {
    collections.add(collection);
    return putRecord(collection, id, value);
  };
  keyStore.set = (name, bytes) => {
    keyNames.add(name);
    return setKey(name, bytes);
  };
  return { database, keyStore, keyNames, collections };
}

/** A service over memory storage and a fake client; `puts` records the requests. */
export async function setup(snapshot: () => Uint8Array = () => SNAPSHOT) {
  const clock = { time: NOW, nowMs: () => clock.time };
  const { database, keyStore, keyNames, collections } = spiedStorage();
  const puts: PutBackupRequest[] = [];
  const script: { errors: (RelayErrorKind | null)[]; remote: number } = {
    errors: [],
    remote: 0,
  };
  const client = {
    putBackup: (request) => {
      puts.push(request);
      const kind = script.errors.shift() ?? null;
      return kind === null
        ? Promise.resolve({ counter: request.counter, updatedAt: clock.time })
        : Promise.reject(new RelayError(kind));
    },
    getBackup: () =>
      script.remote < 0
        ? Promise.reject(new RelayError("network"))
        : Promise.resolve({
            schemaVersion: 1,
            counter: script.remote,
            ciphertext: "",
            updatedAt: clock.time,
          }),
  } as BackupClient;
  const service = createBackupService({
    database,
    keyStore,
    sodium: await sodiumOf(),
    clock,
    snapshot: () => Promise.resolve(snapshot()),
    client: () => client,
  });
  return {
    service,
    clock,
    database,
    keyStore,
    keyNames,
    collections,
    puts,
    script,
  };
}
