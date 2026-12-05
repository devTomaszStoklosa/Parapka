import { afterEach, expect, it, vi } from "vitest";

import { createMemoryDatabase } from "../data/memory-database";
import type { Platform } from "../platform/context";
import { createMemoryKeyStore } from "../platform/memory-key-store";
import { webSha256 } from "../platform/sha256";
import { createWebSodium } from "../platform/web-sodium";
import {
  OLD_SIGNING_KEY,
  PENDING_REVOCATION,
  RECOVERY_COLLECTION,
} from "./restore";
import { wireRevocation } from "./revocation-wiring";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("deletes the old device on the relay", async () => {
  const sodium = await createWebSodium();
  const database = createMemoryDatabase();
  const keyStore = createMemoryKeyStore();
  await database.put(RECOVERY_COLLECTION, PENDING_REVOCATION, {
    oldDeviceId: "old-device",
    restoredAt: "2026-01-01T00:00:00.000Z",
  });
  await keyStore.set(OLD_SIGNING_KEY, sodium.signKeyPair().privateKey);
  const platform = {
    sodium,
    keyStore,
    database,
    clock: { nowMs: () => 1_000 },
    sha256: webSha256,
    relayUrl: "unused-relay",
    appUrl: "unused",
  } as unknown as Platform;
  const calls: string[] = [];
  vi.stubGlobal("fetch", (url: string, init: { method: string }) => {
    calls.push(`${init.method} ${url}`);
    const challenge = url.endsWith("/challenges");
    return Promise.resolve({
      status: challenge ? 201 : 204,
      text: () =>
        Promise.resolve(
          challenge ? JSON.stringify({ challengeId: "c", nonce: "n" }) : "{}",
        ),
    });
  });
  expect(wireRevocation(platform)).toBe(wireRevocation(platform));
  expect(await wireRevocation(platform).run()).toBe("done");
  expect(calls).toContain("DELETE unused-relay/v1/devices/old-device");
});
