import { base64urlEncode, type BackupKeys } from "@parapka/crypto";

import { wireChores } from "../chores/wiring";
import { createBackupClient } from "../net/backup-client";
import type { Platform } from "../platform/context";
import { createBackupService } from "./backup-service";
import { createSnapshot } from "./snapshot";

/** The relay client of a backup, signing with the `auth` key of `keys`. */
export function createBackupClientFor(platform: Platform, keys: BackupKeys) {
  return createBackupClient({
    baseUrl: platform.relayUrl,
    fetch: (url, init) => globalThis.fetch(url, init),
    sodium: platform.sodium,
    sha256: platform.sha256,
    backupId: base64urlEncode(keys.backupId),
    authPrivateKey: keys.auth.privateKey,
  });
}

function buildBackup(platform: Platform) {
  const { database, keyStore, sodium, clock } = platform;
  return createBackupService({
    database,
    keyStore,
    sodium,
    clock,
    snapshot: () =>
      createSnapshot({
        database,
        clock,
        credentials: () => wireChores(platform).identity.credentials(),
      }),
    client: (keys) => createBackupClientFor(platform, keys),
  });
}

const wiredBackups = new WeakMap<Platform, ReturnType<typeof buildBackup>>();

/** The backup service of the platform: one per platform. */
export function wireBackup(platform: Platform) {
  const service = wiredBackups.get(platform) ?? buildBackup(platform);
  wiredBackups.set(platform, service);
  return service;
}
