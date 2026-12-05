import { base64urlEncode } from "@parapka/crypto";

import { wireChores } from "../chores/wiring";
import { createBackupClient } from "../net/backup-client";
import type { Platform } from "../platform/context";
import { createBackupService } from "./backup-service";
import { createSnapshot } from "./snapshot";

function buildBackup(platform: Platform) {
  const { database, keyStore, sodium, sha256, clock } = platform;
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
    client: (keys) =>
      createBackupClient({
        baseUrl: platform.relayUrl,
        fetch: (url, init) => globalThis.fetch(url, init),
        sodium,
        sha256,
        backupId: base64urlEncode(keys.backupId),
        authPrivateKey: keys.auth.privateKey,
      }),
  });
}

const wiredBackups = new WeakMap<Platform, ReturnType<typeof buildBackup>>();

/** The backup service of the platform: one per platform. */
export function wireBackup(platform: Platform) {
  const service = wiredBackups.get(platform) ?? buildBackup(platform);
  wiredBackups.set(platform, service);
  return service;
}
