import { describe, expect, it, vi } from "vitest";

import { createMemoryDatabase } from "../data/memory-database";
import { createMemoryKeyStore } from "../platform/memory-key-store";
import { finishRestore, type FinishDeps } from "./restore-finish";
import type { FoundBackup } from "./restore-source";

const RECOVERY_KEY = Uint8Array.from({ length: 20 }, (_, i) => i + 1);
const PROFILE = { name: "Ala", pinDecision: "set" };

const found: FoundBackup = {
  recoveryKey: RECOVERY_KEY,
  counter: 4,
  updatedAt: 99,
  snapshot: {
    format: "parapka-backup",
    version: 1,
    createdAt: "2026-05-01T12:00:00.000Z",
    device: null,
    collections: { profile: [{ id: "me", value: PROFILE }] },
  },
};

function setup(adopt: () => Promise<void> = () => Promise.resolve()) {
  const database = createMemoryDatabase();
  const adoptSpy = vi.fn<FinishDeps["adopt"]>(async () => {
    expect(await database.get("profile", "me")).not.toBeNull();
    return adopt();
  });
  const restore = {
    database,
    keyStore: createMemoryKeyStore(),
    clock: { nowMs: () => 1 },
    identity: {
      ensureLocal: () => Promise.resolve(),
      deviceId: () => Promise.resolve("new-device"),
    },
  };
  return { database, adopt: adoptSpy, deps: { restore, adopt: adoptSpy } };
}

describe("finishRestore", () => {
  it("imports the profile, then adopts the backup", async () => {
    const { deps, adopt } = setup();
    const result = await finishRestore(deps, found, "skipped");
    expect(result.adopted).toBe(true);
    expect(result.profile).toMatchObject({
      name: "Ala",
      pinDecision: "skipped",
    });
    expect(adopt).toHaveBeenCalledWith(RECOVERY_KEY, {
      counter: 4,
      updatedAt: 99,
    });
  });

  it("passes a not-fresh error on without adopting", async () => {
    const { deps, database, adopt } = setup();
    await database.put("profile", "me", { name: "Ola" });
    await expect(finishRestore(deps, found, "set")).rejects.toMatchObject({
      reason: "not-fresh",
    });
    expect(adopt).not.toHaveBeenCalled();
  });

  it("keeps the data when adopting fails", async () => {
    const { deps, database } = setup(() => Promise.reject(new Error("disk")));
    const result = await finishRestore(deps, found, "set");
    expect(result.adopted).toBe(false);
    expect(await database.get("profile", "me")).not.toBeNull();
  });
});
