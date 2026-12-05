import { base64urlEncode, type Sodium } from "@parapka/crypto";
import { formatHlc } from "@parapka/sync";
import { beforeAll, describe, expect, it } from "vitest";

import { buildExport } from "../data-control/export-data";
import type { JsonValue, LocalDatabase } from "../data/local-database";
import { createMemoryDatabase } from "../data/memory-database";
import { createIdentity } from "../identity/identity";
import { createMemoryKeyStore } from "../platform/memory-key-store";
import { createWebSodium } from "../platform/web-sodium";
import { createSnapshot, parseSnapshot, type Snapshot } from "./snapshot";
import {
  OLD_SIGNING_KEY,
  PENDING_REVOCATION,
  RECOVERY_COLLECTION,
  RestoreError,
  replaceDeviceId,
  restoreSnapshot,
} from "./restore";

const NOW = Date.UTC(2026, 4, 1, 12, 0, 0);
const PARTNER = "partner-device-id-0000";
let sodium: Sodium;

beforeAll(async () => {
  sodium = await createWebSodium();
});

function phone() {
  const database = createMemoryDatabase();
  const keyStore = createMemoryKeyStore();
  const identity = createIdentity({
    sodium,
    keyStore,
    database,
    relay: () => ({
      registerDevice: () => Promise.reject(new Error("offline")),
    }),
  });
  const deps = { database, keyStore, identity, clock: { nowMs: () => NOW } };
  return { ...deps, deps };
}

const field = (value: JsonValue, device: string) => ({
  value,
  hlc: formatHlc({ physical: NOW, counter: 0, deviceId: device }),
});

type Fields = Record<string, { value: JsonValue; hlc: string }>;

const synced = (id: string, fields: Fields) => ({
  shared: false,
  state: { entity: "chore", id, fields, deletedAt: null, restoredAt: null },
  pending: { fields: null },
});

/** The previous phone: its own id, a chore for it, two check-offs and a profile. */
async function oldPhone(registered = true) {
  const old = phone();
  await old.identity.ensureLocal();
  const oldId = (await old.identity.deviceId()) as string;
  const key = (await old.keyStore.get(
    "identity/signing-private",
  )) as Uint8Array;
  await old.database.put("profile", "me", { name: "Ala", pinDecision: "set" });
  await old.database.put(
    "chores",
    "c1",
    synced("c1", {
      title: field("Dishes", oldId),
      assignment: field({ kind: "person", deviceId: oldId }, oldId),
    }),
  );
  const done = (by: string) =>
    synced("x", {
      choreId: field("c1", by),
      completedBy: field(by, by),
      completedAt: field(
        formatHlc({ physical: NOW, counter: 0, deviceId: by }),
        by,
      ),
    });
  await old.database.put("chore-completions", "x1", done(oldId));
  await old.database.put("chore-completions", "x2", done(PARTNER));
  const bytes = await createSnapshot({
    database: old.database,
    clock: old.clock,
    credentials: () =>
      Promise.resolve(
        registered ? { deviceId: oldId, signingPrivateKey: key } : null,
      ),
  });
  return { oldId, key, snapshot: parseSnapshot(bytes) };
}

async function namesOf(database: LocalDatabase) {
  const names = ["profile", "chores", "chore-completions", RECOVERY_COLLECTION];
  const found: string[] = [];
  for (const name of names) {
    if ((await database.list(name)).length > 0) found.push(name);
  }
  return found;
}

async function failing(snapshot: Snapshot, failOn: number) {
  const fresh = phone();
  let puts = 0;
  const database: LocalDatabase = {
    ...fresh.database,
    put: async (collection, id, value) => {
      puts += 1;
      if (puts === failOn) throw new Error("disk full");
      await fresh.database.put(collection, id, value);
    },
  };
  const deps = { ...fresh.deps, database };
  await expect(
    restoreSnapshot(deps, snapshot, { pinDecision: "skipped" }),
  ).rejects.toMatchObject({ reason: "failed" });
  return fresh;
}

describe("restoreSnapshot", () => {
  it("replaces the old device id with the new one and keeps the rest", async () => {
    const { oldId, snapshot } = await oldPhone();
    const fresh = phone();
    await restoreSnapshot(fresh.deps, snapshot, { pinDecision: "skipped" });
    const newId = (await fresh.identity.deviceId()) as string;
    expect(newId).not.toBe(oldId);

    const chore = (await fresh.database.get("chores", "c1")) as ReturnType<
      typeof synced
    >;
    expect(chore.state.fields.assignment?.value).toEqual({
      kind: "person",
      deviceId: newId,
    });
    expect(chore.state.fields.assignment?.hlc).toContain(oldId);
    const own = (await fresh.database.get(
      "chore-completions",
      "x1",
    )) as ReturnType<typeof synced>;
    expect(own.state.fields.completedBy?.value).toBe(newId);
    expect(own.state.fields.completedAt?.value).toContain(oldId);
    const partner = (await fresh.database.get(
      "chore-completions",
      "x2",
    )) as ReturnType<typeof synced>;
    expect(partner.state.fields.completedBy?.value).toBe(PARTNER);
    expect(await fresh.database.get("profile", "me")).toEqual({
      name: "Ala",
      pinDecision: "skipped",
    });
  });

  it("keeps the old signing key and the id for the revocation", async () => {
    const { oldId, key, snapshot } = await oldPhone();
    const fresh = phone();
    await restoreSnapshot(fresh.deps, snapshot, { pinDecision: "set" });
    expect(await fresh.keyStore.get(OLD_SIGNING_KEY)).toEqual(key);
    expect(base64urlEncode(key)).toBe(snapshot.device?.signingPrivateKey);
    expect(
      await fresh.database.get(RECOVERY_COLLECTION, PENDING_REVOCATION),
    ).toEqual({ oldDeviceId: oldId, restoredAt: new Date(NOW).toISOString() });
  });

  it("writes neither the key nor the revocation without a device", async () => {
    const { snapshot } = await oldPhone(false);
    const fresh = phone();
    await restoreSnapshot(fresh.deps, snapshot, { pinDecision: "set" });
    expect(await fresh.keyStore.get(OLD_SIGNING_KEY)).toBeNull();
    expect(await fresh.database.list(RECOVERY_COLLECTION)).toEqual([]);
    expect(await namesOf(fresh.database)).toEqual([
      "profile",
      "chores",
      "chore-completions",
    ]);
  });

  it("leaves the profile out when the snapshot has none", async () => {
    const { snapshot } = await oldPhone(false);
    const collections = Object.fromEntries(
      Object.entries(snapshot.collections).filter(
        ([name]) => name !== "profile",
      ),
    );
    const fresh = phone();
    await restoreSnapshot(
      fresh.deps,
      { ...snapshot, collections },
      { pinDecision: "set" },
    );
    expect(await fresh.database.get("profile", "me")).toBeNull();
  });

  it("refuses a database that has a profile and changes nothing", async () => {
    const { snapshot } = await oldPhone();
    const fresh = phone();
    await fresh.database.put("profile", "me", { name: "Ola" });
    await expect(
      restoreSnapshot(fresh.deps, snapshot, { pinDecision: "set" }),
    ).rejects.toEqual(new RestoreError("not-fresh"));
    expect(await namesOf(fresh.database)).toEqual(["profile"]);
    expect(await fresh.database.get("profile", "me")).toEqual({ name: "Ola" });
    expect(await fresh.keyStore.get(OLD_SIGNING_KEY)).toBeNull();
  });

  it("takes back everything when a write fails in the middle", async () => {
    const { snapshot } = await oldPhone();
    const fresh = await failing(snapshot, 3);
    expect(await namesOf(fresh.database)).toEqual([]);
    expect(await fresh.keyStore.get(OLD_SIGNING_KEY)).toBeNull();
  });

  it("takes back the key when the last write fails", async () => {
    const { snapshot } = await oldPhone();
    const fresh = await failing(snapshot, 5);
    expect(await namesOf(fresh.database)).toEqual([]);
    expect(await fresh.keyStore.get(OLD_SIGNING_KEY)).toBeNull();
  });

  it("fails when the new device id is unknown", async () => {
    const { snapshot } = await oldPhone();
    const fresh = phone();
    const identity = {
      ensureLocal: () => Promise.resolve(),
      deviceId: () => Promise.resolve(null),
    };
    await expect(
      restoreSnapshot({ ...fresh.deps, identity }, snapshot, {
        pinDecision: "set",
      }),
    ).rejects.toMatchObject({ reason: "failed" });
    expect(await namesOf(fresh.database)).toEqual([]);
  });

  it("still fails with `failed` when the rollback cannot delete", async () => {
    const { snapshot } = await oldPhone();
    const fresh = phone();
    const stuck = new Error("stuck");
    const database: LocalDatabase = {
      ...fresh.database,
      put: () => Promise.reject(stuck),
      delete: () => Promise.reject(stuck),
    };
    const keyStore = {
      ...fresh.keyStore,
      set: () => Promise.reject(stuck),
      delete: () => Promise.reject(stuck),
    };
    await expect(
      restoreSnapshot({ ...fresh.deps, database, keyStore }, snapshot, {
        pinDecision: "set",
      }),
    ).rejects.toMatchObject({ reason: "failed" });
  });

  it("makes the export show the assignment as mine (FR-REC-07)", async () => {
    const { snapshot } = await oldPhone();
    const fresh = phone();
    await restoreSnapshot(fresh.deps, snapshot, { pinDecision: "set" });
    const newId = (await fresh.identity.deviceId()) as string;
    await fresh.database.put("identity", "device", { deviceId: newId });
    await fresh.database.put("pair", "current", { deviceId: PARTNER });
    const document = await buildExport(fresh);
    expect(document.chores).toEqual([
      {
        id: "c1",
        title: "Dishes",
        assignment: { kind: "person", person: "me" },
      },
    ]);
    const by = (document.choreCompletions as { completedBy: string }[]).map(
      (completion) => completion.completedBy,
    );
    expect(by.sort()).toEqual(["me", "partner"]);
  });
});

describe("replaceDeviceId", () => {
  it("replaces values and keys deeply, and leaves the rest", () => {
    const input: JsonValue = {
      a: "OLD",
      OLD: [1, "OLD", null, true, { b: "OLD" }],
      hlc: "0001-00001-OLD",
      n: 5,
      nothing: null,
    };
    const copy = structuredClone(input);
    expect(replaceDeviceId(input, "OLD", "NEW")).toEqual({
      a: "NEW",
      NEW: [1, "NEW", null, true, { b: "NEW" }],
      hlc: "0001-00001-OLD",
      n: 5,
      nothing: null,
    });
    expect(input).toEqual(copy);
  });

  it("returns scalars as they are", () => {
    expect(replaceDeviceId(null, "OLD", "NEW")).toBeNull();
    expect(replaceDeviceId(7, "OLD", "NEW")).toBe(7);
    expect(replaceDeviceId("other", "OLD", "NEW")).toBe("other");
  });
});
