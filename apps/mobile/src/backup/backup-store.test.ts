import { describe, expect, it } from "vitest";

import { createMemoryDatabase } from "../data/memory-database";
import { createMemoryKeyStore } from "../platform/memory-key-store";
import { keysOf } from "./backup-test-support";
import {
  BACKUP_KEYS,
  BACKUP_PREVIOUS_KEYS,
  EMPTY_STATE,
  createBackupStore,
  type BackupState,
} from "./backup-store";

function build() {
  const keyStore = createMemoryKeyStore();
  const store = createBackupStore({
    database: createMemoryDatabase(),
    keyStore,
  });
  return { store, keyStore };
}

describe("createBackupStore", () => {
  it("keeps the keys byte for byte in one entry of 144 bytes", async () => {
    const { store, keyStore } = build();
    const keys = await keysOf();
    expect(await store.keys()).toBeNull();
    await store.saveKeys(keys);
    expect(await store.keys()).toEqual(keys);
    expect((await keyStore.get(BACKUP_KEYS))?.length).toBe(144);
  });

  it("returns null for an entry of the wrong length", async () => {
    const { store, keyStore } = build();
    await keyStore.set(BACKUP_KEYS, new Uint8Array(143));
    expect(await store.keys()).toBeNull();
  });

  it("keeps the previous keys like the keys and clears them", async () => {
    const { store, keyStore } = build();
    const keys = await keysOf();
    expect(await store.previousKeys()).toBeNull();
    await store.savePreviousKeys(keys);
    expect(await store.previousKeys()).toEqual(keys);
    await store.saveKeys(keys);
    expect(await keyStore.get(BACKUP_PREVIOUS_KEYS)).toEqual(
      await keyStore.get(BACKUP_KEYS),
    );
    await keyStore.set(BACKUP_PREVIOUS_KEYS, new Uint8Array(143));
    expect(await store.previousKeys()).toBeNull();
    await store.savePreviousKeys(keys);
    await store.clearPreviousKeys();
    expect(await store.previousKeys()).toBeNull();
    expect(await store.keys()).toEqual(keys);
    await store.savePreviousKeys(keys);
    await store.clear();
    expect(await store.previousKeys()).toBeNull();
  });

  it("gives the empty state until one is saved", async () => {
    const { store } = build();
    expect(await store.state()).toEqual(EMPTY_STATE);
    const state: BackupState = {
      counter: 3,
      lastSuccessAtMs: 5,
      lastAttemptAtMs: 6,
      lastFailure: "offline",
    };
    await store.saveState(state);
    expect(await store.state()).toEqual(state);
  });

  it("keeps the consent and clears keys, state and consent", async () => {
    const { store } = build();
    expect(await store.consent()).toBeNull();
    await store.saveKeys(await keysOf());
    await store.saveState({ ...EMPTY_STATE, counter: 1 });
    await store.saveConsent({
      consentedAt: "2026-05-01T12:00:00.000Z",
      textVersion: 1,
    });
    expect((await store.consent())?.textVersion).toBe(1);
    await store.clear();
    expect(await store.keys()).toBeNull();
    expect(await store.state()).toEqual(EMPTY_STATE);
    expect(await store.consent()).toBeNull();
  });
});
