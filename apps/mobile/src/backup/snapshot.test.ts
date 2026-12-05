import { base64urlEncode } from "@parapka/crypto";
import { describe, expect, it } from "vitest";

import { createMemoryDatabase } from "../data/memory-database";
import {
  NOT_BACKED_UP_COLLECTIONS,
  SYNCED_BACKED_UP,
} from "./backup-collections";
import { createSnapshot, parseSnapshot, type Snapshot } from "./snapshot";

const NOW = Date.UTC(2026, 4, 1, 12, 0, 0);
const KEY = new Uint8Array([1, 2, 3, 250, 251, 252]);
const CREDENTIALS = { deviceId: "device-secret-id", signingPrivateKey: KEY };

async function snapshotOf(
  database = createMemoryDatabase(),
  credentials: typeof CREDENTIALS | null = CREDENTIALS,
) {
  const bytes = await createSnapshot({
    database,
    clock: { nowMs: () => NOW },
    credentials: () => Promise.resolve(credentials),
  });
  return { bytes, snapshot: parseSnapshot(bytes) };
}

describe("createSnapshot", () => {
  it("keeps the private data as it is and skips empty collections", async () => {
    const database = createMemoryDatabase();
    await database.put("profile", "me", { name: "Ala" });
    await database.put("period-logs", "2026-04-01", { flow: "light" });
    await database.put("checkin-own", "w1", { answers: [1, 2] });
    const { snapshot } = await snapshotOf(database);
    expect(snapshot.collections).toEqual({
      profile: [{ id: "me", value: { name: "Ala" } }],
      "period-logs": [{ id: "2026-04-01", value: { flow: "light" } }],
      "checkin-own": [{ id: "w1", value: { answers: [1, 2] } }],
    });
    expect(snapshot.createdAt).toBe(new Date(NOW).toISOString());
  });

  it("writes synced records as private copies and leaves the database", async () => {
    const database = createMemoryDatabase();
    for (const name of SYNCED_BACKED_UP) {
      await database.put(name, "r1", { title: name, shared: true });
    }
    const { snapshot } = await snapshotOf(database);
    for (const name of SYNCED_BACKED_UP) {
      expect(snapshot.collections[name]).toEqual([
        { id: "r1", value: { title: name, shared: false } },
      ]);
      expect(await database.get(name, "r1")).toEqual({
        title: name,
        shared: true,
      });
    }
  });

  it("keeps the other data of the person out (FR-REC-03)", async () => {
    const database = createMemoryDatabase();
    for (const name of NOT_BACKED_UP_COLLECTIONS) {
      await database.put(name, "x", { marker: `SECRET-${name}` });
    }
    await database.put("profile", "me", { name: "Ala" });
    const { bytes } = await snapshotOf(database);
    const text = new TextDecoder().decode(bytes);
    for (const name of NOT_BACKED_UP_COLLECTIONS) {
      expect(text).not.toContain(`SECRET-${name}`);
    }
  });

  it("puts the device and its key only in the device field", async () => {
    const { snapshot, bytes } = await snapshotOf();
    const key = base64urlEncode(KEY);
    expect(snapshot.device).toEqual({
      deviceId: CREDENTIALS.deviceId,
      signingPrivateKey: key,
    });
    const rest = JSON.stringify({ ...snapshot, device: null });
    expect(rest).not.toContain(key);
    expect(rest).not.toContain(CREDENTIALS.deviceId);
    expect(bytes.length).toBeGreaterThan(rest.length);
  });

  it("has no device without credentials", async () => {
    const { snapshot } = await snapshotOf(createMemoryDatabase(), null);
    expect(snapshot.device).toBeNull();
  });
});

describe("parseSnapshot", () => {
  const valid: Snapshot = {
    format: "parapka-backup",
    version: 1,
    createdAt: "2026-05-01T12:00:00.000Z",
    device: null,
    collections: { profile: [{ id: "me", value: { name: "Ala" } }] },
  };
  const encode = (value: unknown) =>
    new TextEncoder().encode(JSON.stringify(value));

  it("returns a valid snapshot as it was made", async () => {
    const database = createMemoryDatabase();
    await database.put("profile", "me", { name: "Ala" });
    const bytes = await createSnapshot({
      database,
      clock: { nowMs: () => NOW },
      credentials: () => Promise.resolve(CREDENTIALS),
    });
    expect(parseSnapshot(bytes)).toEqual(
      JSON.parse(new TextDecoder().decode(bytes)),
    );
    expect(parseSnapshot(encode(valid))).toEqual(valid);
  });

  it.each([
    ["not JSON", new TextEncoder().encode("{nope")],
    ["invalid UTF-8", new Uint8Array([0xff, 0xfe])],
    ["not an object", encode([1])],
    ["wrong format", encode({ ...valid, format: "other" })],
    ["wrong version", encode({ ...valid, version: 2 })],
    ["wrong date", encode({ ...valid, createdAt: "yesterday" })],
    ["date not a string", encode({ ...valid, createdAt: 5 })],
    ["device not an object", encode({ ...valid, device: "d" })],
    [
      "device without id",
      encode({ ...valid, device: { deviceId: "", signingPrivateKey: "k" } }),
    ],
    ["device without key", encode({ ...valid, device: { deviceId: "d" } })],
    ["collections not an object", encode({ ...valid, collections: [] })],
    [
      "collection not a list",
      encode({ ...valid, collections: { profile: {} } }),
    ],
    ["collection lock", encode({ ...valid, collections: { lock: [] } })],
    ["collection pair", encode({ ...valid, collections: { pair: [] } })],
    [
      "record without id",
      encode({ ...valid, collections: { profile: [{ value: 1 }] } }),
    ],
    [
      "record not an object",
      encode({ ...valid, collections: { profile: [1] } }),
    ],
  ])("rejects %s", (_name, bytes) => {
    expect(() => parseSnapshot(bytes)).toThrow("Invalid backup data");
  });
});
