import { expect, it, vi } from "vitest";

import { createMemoryDatabase } from "../data/memory-database";
import { RelayError, type RelayErrorKind } from "../net/relay-error";
import { createMemoryKeyStore } from "../platform/memory-key-store";
import {
  OLD_SIGNING_KEY,
  PENDING_REVOCATION,
  RECOVERY_COLLECTION,
} from "./restore";
import { createRevocation } from "./revocation";

const OLD_KEY = new Uint8Array(64).fill(7);

async function setup(stored: { key?: boolean; record?: boolean } = {}) {
  const database = createMemoryDatabase();
  const keyStore = createMemoryKeyStore();
  if (stored.record !== false) {
    await database.put(RECOVERY_COLLECTION, PENDING_REVOCATION, {
      oldDeviceId: "old",
      restoredAt: "2026-01-01T00:00:00.000Z",
    });
  }
  if (stored.key !== false) await keyStore.set(OLD_SIGNING_KEY, OLD_KEY);
  const deleteDevice = vi.fn(() => Promise.resolve());
  const client = vi.fn(() => ({ deleteDevice }));
  const revocation = createRevocation({ database, keyStore, client });
  const left = async () => [
    await revocation.pending(),
    (await keyStore.get(OLD_SIGNING_KEY)) !== null,
  ];
  return { revocation, client, deleteDevice, left };
}

it("does nothing without a record", async () => {
  const { revocation, client } = await setup({ record: false });
  expect(await revocation.pending()).toBe(false);
  expect(await revocation.run()).toBe("none");
  expect(client).not.toHaveBeenCalled();
});

it("deletes the old device and cleans up", async () => {
  const { revocation, client, deleteDevice, left } = await setup();
  expect(await revocation.pending()).toBe(true);
  expect(await revocation.run()).toBe("done");
  expect(client).toHaveBeenCalledWith({
    deviceId: "old",
    signingPrivateKey: OLD_KEY,
  });
  expect(deleteDevice).toHaveBeenCalledTimes(1);
  expect(await left()).toEqual([false, false]);
  expect(await revocation.run()).toBe("none");
});

it.each(["notFound", "unauthorized"] as const)(
  "cleans up when the relay answers %s",
  async (kind) => {
    const { revocation, deleteDevice, left } = await setup();
    deleteDevice.mockRejectedValueOnce(new RelayError(kind));
    expect(await revocation.run()).toBe("done");
    expect(await left()).toEqual([false, false]);
  },
);

it.each([
  ["network", "offline"],
  ["server", "failed"],
] as [RelayErrorKind, string][])(
  "keeps everything on %s and retries",
  async (kind, result) => {
    const { revocation, deleteDevice, left } = await setup();
    deleteDevice.mockRejectedValueOnce(new RelayError(kind));
    expect(await revocation.run()).toBe(result);
    expect(await left()).toEqual([true, true]);
    expect(await revocation.run()).toBe("done");
    expect(await left()).toEqual([false, false]);
  },
);

it("keeps everything on an unknown error", async () => {
  const { revocation, deleteDevice, left } = await setup();
  deleteDevice.mockRejectedValueOnce(new Error("boom"));
  expect(await revocation.run()).toBe("failed");
  expect(await left()).toEqual([true, true]);
});

it("drops a record without a key", async () => {
  const { revocation, client } = await setup({ key: false });
  expect(await revocation.run()).toBe("none");
  expect(await revocation.pending()).toBe(false);
  expect(client).not.toHaveBeenCalled();
});

it("shares one request between parallel runs", async () => {
  const { revocation, deleteDevice } = await setup();
  const results = await Promise.all([revocation.run(), revocation.run()]);
  expect(results).toEqual(["done", "done"]);
  expect(deleteDevice).toHaveBeenCalledTimes(1);
});
