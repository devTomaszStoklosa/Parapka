import { describe, expect, it } from "vitest";
import {
  BACKUP_RETENTION_MS,
  RETENTION_MS,
  purgeExpiredBackups,
  purgeTechnicalData,
} from "./retention.js";
import { MemoryStore } from "./store/memory-store.js";

describe("purgeTechnicalData", () => {
  it("deletes challenges and invitations older than 14 days", async () => {
    const store = new MemoryStore();
    const start = 1_700_000_000_000;
    await store.putChallenge({
      challengeId: "c1",
      deviceId: "d1",
      nonce: "n",
      expiresAtMs: start + 5 * 60 * 1000,
    });
    await store.putInvitation({
      invitationId: "i1",
      deviceId: "d1",
      expiresAtMs: start + 24 * 60 * 60 * 1000,
      acceptedByDeviceId: null,
      encryptedKeysB: null,
    });
    await store.putChallenge({
      challengeId: "fresh",
      deviceId: "d1",
      nonce: "n",
      expiresAtMs: start + RETENTION_MS + 60_000,
    });

    await purgeTechnicalData(store, { nowMs: () => start + RETENTION_MS });

    expect(await store.takeChallenge("c1")).toBeNull();
    expect(await store.getInvitation("i1")).toBeNull();
    expect(await store.takeChallenge("fresh")).not.toBeNull();
  });
});

describe("purgeExpiredBackups", () => {
  it("deletes backups not written for 365 days and counts them", async () => {
    const store = new MemoryStore();
    const now = 1_800_000_000_000;
    const backup = (backupId: string, updatedAtMs: number) => ({
      backupId,
      publicKey: "k",
      schemaVersion: 1,
      counter: 1,
      ciphertext: new Uint8Array(1),
      createdAtMs: updatedAtMs,
      updatedAtMs,
    });
    await store.putBackup(backup("old", now - BACKUP_RETENTION_MS), 10);
    await store.putBackup(backup("young", now - BACKUP_RETENTION_MS + 1), 10);

    const deleted = await purgeExpiredBackups(store, { nowMs: () => now });

    expect(deleted).toBe(1);
    expect(await store.getBackup("old")).toBeNull();
    expect(await store.getBackup("young")).not.toBeNull();
  });
});
