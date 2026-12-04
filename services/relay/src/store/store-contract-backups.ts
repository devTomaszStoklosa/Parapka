import { expect, it } from "vitest";
import type { BackupRecord, RelayStore } from "./store.js";

type GetStore = () => RelayStore;

const BACKUP: BackupRecord = {
  backupId: "b1",
  publicKey: "key1",
  schemaVersion: 1,
  counter: 1,
  ciphertext: new Uint8Array([1, 2, 3]),
  createdAtMs: 10,
  updatedAtMs: 10,
};

function storeTests(store: GetStore): void {
  it("returns null for a missing backup", async () => {
    expect(await store().getBackup("b1")).toBeNull();
  });

  it("stores a backup and reads the same bytes and fields", async () => {
    expect(await store().putBackup(BACKUP, 5)).toBe("stored");
    const read = await store().getBackup("b1");
    expect(read).toEqual(BACKUP);
    expect(read?.ciphertext).toBeInstanceOf(Uint8Array);
  });

  it("ignores a write with the same or a lower counter", async () => {
    await store().putBackup({ ...BACKUP, counter: 5 }, 5);
    const other = {
      ...BACKUP,
      ciphertext: new Uint8Array([9]),
      updatedAtMs: 20,
    };
    expect(await store().putBackup({ ...other, counter: 5 }, 5)).toBe("stale");
    expect(await store().putBackup({ ...other, counter: 4 }, 5)).toBe("stale");
    expect(await store().getBackup("b1")).toEqual({ ...BACKUP, counter: 5 });
  });

  it("overwrites with a higher counter and keeps key and creation", async () => {
    await store().putBackup(BACKUP, 5);
    const next = {
      ...BACKUP,
      publicKey: "key2",
      schemaVersion: 2,
      counter: 2,
      ciphertext: new Uint8Array([7, 8]),
      createdAtMs: 30,
      updatedAtMs: 30,
    };
    expect(await store().putBackup(next, 5)).toBe("stored");
    expect(await store().getBackup("b1")).toEqual({
      ...next,
      publicKey: "key1",
      createdAtMs: 10,
    });
  });

  it("refuses a new backup at the limit but updates an existing one", async () => {
    await store().putBackup(BACKUP, 1);
    expect(await store().putBackup({ ...BACKUP, backupId: "b2" }, 1)).toBe(
      "full",
    );
    expect(await store().getBackup("b2")).toBeNull();
    expect(await store().putBackup({ ...BACKUP, counter: 2 }, 1)).toBe(
      "stored",
    );
  });
}

function deleteTests(store: GetStore): void {
  it("deletes a backup once", async () => {
    await store().putBackup(BACKUP, 5);
    expect(await store().deleteBackup("b1")).toBe(true);
    expect(await store().deleteBackup("b1")).toBe(false);
    expect(await store().getBackup("b1")).toBeNull();
  });

  it("deletes the backups updated at or before the cutoff", async () => {
    for (const [id, updatedAtMs] of [
      ["old", 5],
      ["edge", 10],
      ["new", 11],
    ] as const) {
      await store().putBackup({ ...BACKUP, backupId: id, updatedAtMs }, 5);
    }
    expect(await store().deleteBackupsUpdatedBefore(10)).toBe(2);
    expect(await store().getBackup("old")).toBeNull();
    expect(await store().getBackup("edge")).toBeNull();
    expect(await store().getBackup("new")).not.toBeNull();
  });

  it("does not share the ciphertext with the caller", async () => {
    const input = { ...BACKUP, ciphertext: new Uint8Array([1, 2, 3]) };
    await store().putBackup(input, 5);
    input.ciphertext[0] = 99;
    const read = await store().getBackup("b1");
    read?.ciphertext.fill(77);
    expect((await store().getBackup("b1"))?.ciphertext).toEqual(
      new Uint8Array([1, 2, 3]),
    );
  });
}

export function backupTests(store: GetStore): void {
  storeTests(store);
  deleteTests(store);
}
