import { formatRecoveryKey } from "@parapka/crypto";
import { afterEach, expect, it, vi } from "vitest";

import { createMemoryDatabase } from "../data/memory-database";
import type { Platform } from "../platform/context";
import { createMemoryKeyStore } from "../platform/memory-key-store";
import { webSha256 } from "../platform/sha256";
import { createWebSodium } from "../platform/web-sodium";
import { wireRestore } from "./restore-wiring";
import { wireBackup } from "./wiring";

async function setup() {
  const platform: Platform = {
    sodium: await createWebSodium(),
    keyStore: createMemoryKeyStore(),
    clock: { nowMs: () => Date.UTC(2026, 4, 1) },
    database: createMemoryDatabase(),
    sha256: webSha256,
    relayUrl: "unused",
    appUrl: "unused",
  };
  return { platform };
}

afterEach(() => vi.unstubAllGlobals());

it("rejects a bad key without calling the network", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const { platform } = await setup();
  expect(await wireRestore(platform).lookup("nonsense")).toEqual({
    ok: false,
    error: "invalid-key",
  });
  expect(fetch).not.toHaveBeenCalled();
});

it("builds the relay client for a valid key", async () => {
  const fetch = vi.fn(() =>
    Promise.resolve(new Response("{}", { status: 404 })),
  );
  vi.stubGlobal("fetch", fetch);
  const { platform } = await setup();
  const key = Uint8Array.from({ length: 20 }, (_, i) => i + 1);
  const text = formatRecoveryKey(platform.sodium, key);
  expect(await wireRestore(platform).lookup(text)).toEqual({
    ok: false,
    error: "not-found",
  });
  expect(fetch).toHaveBeenCalledOnce();
});

it("restores the profile and turns the backup on", async () => {
  const { platform } = await setup();
  const key = Uint8Array.from({ length: 20 }, (_, i) => i + 1);
  const result = await wireRestore(platform).finish(
    {
      recoveryKey: key,
      counter: 2,
      updatedAt: 5,
      snapshot: {
        format: "parapka-backup",
        version: 1,
        createdAt: "2026-05-01T12:00:00.000Z",
        device: null,
        collections: { profile: [{ id: "me", value: { name: "Ala" } }] },
      },
    },
    "skipped",
  );
  expect(result.profile).toMatchObject({ name: "Ala" });
  expect((await wireBackup(platform).status()).enabled).toBe(true);
});
