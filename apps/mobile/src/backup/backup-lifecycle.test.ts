import { base64urlEncode, deriveBackupKeys, openBackup } from "@parapka/crypto";
import { describe, expect, it } from "vitest";

import { base64Decode } from "../sync/base64";
import { BACKUP_KEYS, BACKUP_PREVIOUS_KEYS } from "./backup-store";
import {
  RECOVERY_KEY,
  SNAPSHOT,
  keysOf,
  setup,
  sodiumOf,
} from "./backup-test-support";

const NEW_KEY = Uint8Array.from({ length: 20 }, (_, i) => i + 101);
const idOf = (keys: { backupId: Uint8Array }) => base64urlEncode(keys.backupId);

describe("disable", () => {
  it("deletes the copy and clears keys, state and consent", async () => {
    const { service, deletes } = await setup();
    await service.enable(RECOVERY_KEY);
    expect(await service.disable()).toBe("done");
    expect(deletes).toEqual([idOf(await keysOf())]);
    expect(await service.status()).toMatchObject({
      enabled: false,
      consent: null,
      counter: 0,
    });
  });

  it.each([
    ["network", "offline"],
    ["unauthorized", "failed"],
  ] as const)("keeps everything on %s and works again", async (kind, out) => {
    const { service, script, deletes } = await setup();
    await service.enable(RECOVERY_KEY);
    script.deleteErrors.push(kind);
    expect(await service.disable()).toBe(out);
    expect(await service.status()).toMatchObject({ enabled: true });
    expect((await service.status()).consent).not.toBeNull();
    expect(await service.disable()).toBe("done");
    expect(deletes).toHaveLength(1);
    expect((await service.status()).enabled).toBe(false);
  });

  it("does nothing on the relay when the backup is off", async () => {
    const { service, deletes, clients } = await setup();
    expect(await service.disable()).toBe("done");
    expect(deletes).toEqual([]);
    expect(clients).toEqual([]);
  });

  it("deletes both copies when the old one is pending", async () => {
    const { service, script, deletes } = await setup();
    await service.enable(RECOVERY_KEY);
    script.deleteErrors.push("network");
    await service.rotate(NEW_KEY);
    expect(await service.disable()).toBe("done");
    expect(deletes).toHaveLength(2);
    expect(await service.status()).toMatchObject({ pendingDeletion: false });
  });
});

describe("rotate", () => {
  it("writes the new copy, then drops the old one", async () => {
    const { service, puts, deletes, keyStore } = await setup();
    await service.enable(RECOVERY_KEY);
    const old = await keysOf();
    const fresh = deriveBackupKeys(await sodiumOf(), NEW_KEY);
    expect(await service.rotate(NEW_KEY)).toBe("done");
    const put = puts[puts.length - 1];
    expect(put?.counter).toBe(1);
    expect(put?.publicKey).toBe(base64urlEncode(fresh.auth.publicKey));
    const opened = openBackup(await sodiumOf(), fresh, {
      schemaVersion: put?.schemaVersion ?? 0,
      counter: 1,
      ciphertext: base64Decode(put?.ciphertext ?? ""),
    });
    expect(opened).toEqual(SNAPSHOT);
    expect(deletes).toEqual([idOf(old)]);
    expect(await keyStore.get(BACKUP_PREVIOUS_KEYS)).toBeNull();
    expect((await keyStore.get(BACKUP_KEYS))?.slice(0, 16)).toEqual(
      fresh.backupId,
    );
    expect(await service.status()).toMatchObject({
      counter: 1,
      pendingDeletion: false,
      lastFailure: null,
    });
  });

  it("changes nothing locally when the new copy fails", async () => {
    const { service, script, keyStore, deletes } = await setup();
    await service.enable(RECOVERY_KEY);
    const before = await keyStore.get(BACKUP_KEYS);
    script.errors.push("network");
    expect(await service.rotate(NEW_KEY)).toBe("offline");
    expect(await keyStore.get(BACKUP_KEYS)).toEqual(before);
    expect(await keyStore.get(BACKUP_PREVIOUS_KEYS)).toBeNull();
    expect(deletes).toEqual([]);
  });

  it("keeps the old keys to retry when the deletion fails", async () => {
    const { service, script, deletes } = await setup();
    await service.enable(RECOVERY_KEY);
    script.deleteErrors.push("network");
    expect(await service.rotate(NEW_KEY)).toBe("done");
    expect((await service.status()).pendingDeletion).toBe(true);
    expect(await service.runIfDue()).toBe("skipped");
    expect(deletes).toEqual([idOf(await keysOf())]);
    expect((await service.status()).pendingDeletion).toBe(false);
  });

  it("does not overwrite pending keys of the oldest copy", async () => {
    const { service, script, puts, deletes, keyStore } = await setup();
    await service.enable(RECOVERY_KEY);
    const oldest = await keyStore.get(BACKUP_KEYS);
    script.deleteErrors.push("network", "network");
    await service.rotate(NEW_KEY);
    const putsBefore = puts.length;
    const second = Uint8Array.from({ length: 20 }, (_, i) => i + 51);
    expect(await service.rotate(second)).toBe("offline");
    expect(puts).toHaveLength(putsBefore);
    expect(await keyStore.get(BACKUP_PREVIOUS_KEYS)).toEqual(oldest);
    expect(await service.runIfDue()).toBe("skipped");
    expect(deletes).toEqual([idOf(await keysOf())]);
    expect(await service.rotate(second)).toBe("done");
  });

  it("only clears previous keys that equal the current ones", async () => {
    const { service, keyStore, deletes } = await setup();
    await service.enable(RECOVERY_KEY);
    await keyStore.set(
      BACKUP_PREVIOUS_KEYS,
      (await keyStore.get(BACKUP_KEYS)) as Uint8Array,
    );
    expect(await service.runIfDue()).toBe("skipped");
    expect(deletes).toEqual([]);
    expect(await service.status()).toMatchObject({ pendingDeletion: false });
  });

  it("fails for the same key, a conflict and without a backup", async () => {
    const { service, script } = await setup();
    expect(await service.rotate(NEW_KEY)).toBe("failed");
    await service.enable(RECOVERY_KEY);
    expect(await service.rotate(RECOVERY_KEY)).toBe("failed");
    script.errors.push("conflict");
    expect(await service.rotate(NEW_KEY)).toBe("failed");
  });

  it("queues a backupNow behind it; backupNow after disable fails", async () => {
    const { service, puts } = await setup();
    await service.enable(RECOVERY_KEY);
    const fresh = deriveBackupKeys(await sodiumOf(), NEW_KEY);
    const results = await Promise.all([
      service.rotate(NEW_KEY),
      service.backupNow(),
    ]);
    expect(results).toEqual(["done", "done"]);
    expect(puts.slice(-2).map((put) => put.counter)).toEqual([1, 2]);
    expect(puts.at(-1)?.publicKey).toBe(base64urlEncode(fresh.auth.publicKey));
    await service.disable();
    expect(await service.backupNow()).toBe("failed");
  });
});
