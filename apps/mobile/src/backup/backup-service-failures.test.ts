import { describe, expect, it, vi } from "vitest";

import { createMemoryDatabase } from "../data/memory-database";
import type { Platform } from "../platform/context";
import { createMemoryKeyStore } from "../platform/memory-key-store";
import { webSha256 } from "../platform/sha256";

import type { RelayErrorKind } from "../net/relay-error";
import { RECOVERY_KEY, NOW, setup, sodiumOf } from "./backup-test-support";
import { wireBackup } from "./wiring";

describe("failures of backupNow", () => {
  it.each<[RelayErrorKind, string]>([
    ["network", "offline"],
    ["tooLarge", "too-large"],
    ["rateLimited", "rate-limited"],
    ["server", "failed"],
    ["unauthorized", "failed"],
  ])("maps %s to %s and keeps counter and success", async (kind, expected) => {
    const { service, clock, script } = await setup();
    await service.enable(RECOVERY_KEY);
    const before = await service.status();
    clock.time += 1000;
    script.errors.push(kind);
    expect(await service.backupNow()).toBe(expected);
    expect(await service.status()).toMatchObject({
      counter: before.counter,
      lastSuccessAtMs: before.lastSuccessAtMs,
      lastAttemptAtMs: clock.time,
      lastFailure: expected,
    });
  });

  it("reads the counter of the relay on a conflict and tries once more", async () => {
    const { service, script, puts } = await setup();
    await service.enable(RECOVERY_KEY);
    script.remote = 5;
    script.errors.push("conflict");
    expect(await service.backupNow()).toBe("done");
    expect(puts.map((put) => put.counter)).toEqual([1, 2, 6]);
    expect((await service.status()).counter).toBe(6);
  });

  it("fails on a second conflict", async () => {
    const { service, script, puts } = await setup();
    await service.enable(RECOVERY_KEY);
    script.remote = 5;
    script.errors.push("conflict", "conflict");
    expect(await service.backupNow()).toBe("failed");
    expect(puts).toHaveLength(3);
    expect((await service.status()).counter).toBe(5);
  });

  it("reports the error when the relay counter cannot be read", async () => {
    const { service, script } = await setup();
    await service.enable(RECOVERY_KEY);
    script.errors.push("conflict");
    script.remote = -1;
    expect(await service.backupNow()).toBe("offline");
  });
});

describe("other failures", () => {
  it("maps a snapshot that fails to failed", async () => {
    const { service } = await setup(() => undefined as never);
    expect(await service.enable(RECOVERY_KEY)).toBe("failed");
  });

  it("stays disabled when the consent cannot be saved and enables on retry", async () => {
    const { service, database, keyStore } = await setup();
    const put = database.put.bind(database);
    database.put = () => Promise.reject(new Error("disk full"));
    await expect(service.enable(RECOVERY_KEY)).rejects.toThrow("disk full");
    expect((await service.status()).enabled).toBe(false);
    expect(await keyStore.get("backup/keys")).toBeNull();
    database.put = put;
    expect(await service.enable(RECOVERY_KEY)).toBe("done");
    expect((await service.status()).enabled).toBe(true);
  });

  it("stays disabled when the state cannot be saved in adopt and adopts on retry", async () => {
    const { service, database, keyStore } = await setup();
    const remote = { counter: 7, updatedAt: 123 };
    const put = database.put.bind(database);
    database.put = () => Promise.reject(new Error("disk full"));
    await expect(service.adopt(RECOVERY_KEY, remote)).rejects.toThrow(
      "disk full",
    );
    expect((await service.status()).enabled).toBe(false);
    expect(await keyStore.get("backup/keys")).toBeNull();
    database.put = put;
    await service.adopt(RECOVERY_KEY, remote);
    expect(await service.status()).toMatchObject({
      enabled: true,
      counter: 7,
      lastSuccessAtMs: 123,
    });
  });
});

describe("wireBackup", () => {
  it("builds one service per platform that backs up through the relay", async () => {
    const fetch = vi.fn(() => Promise.reject(new Error("offline")));
    vi.stubGlobal("fetch", fetch);
    const platform = {
      sodium: await sodiumOf(),
      keyStore: createMemoryKeyStore(),
      clock: { nowMs: () => NOW },
      database: createMemoryDatabase(),
      sha256: webSha256,
      relayUrl: "unused",
      appUrl: "unused",
    } satisfies Platform;
    const service = wireBackup(platform);
    expect(wireBackup(platform)).toBe(service);
    expect(await service.enable(RECOVERY_KEY)).toBe("offline");
    expect(fetch).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
