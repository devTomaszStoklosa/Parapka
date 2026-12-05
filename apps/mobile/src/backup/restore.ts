import { base64urlDecode } from "@parapka/crypto";
import type { Clock } from "@parapka/domain";

import type { JsonValue, LocalDatabase } from "../data/local-database";
import type { PinDecision } from "../data/profile";
import type { Identity } from "../identity/identity";
import type { KeyStore } from "../platform/key-store";
import type { Snapshot } from "./snapshot";

/** Name in the `KeyStore` of the signing key of the lost phone. */
export const OLD_SIGNING_KEY = "recovery/old-signing-private";
export const RECOVERY_COLLECTION = "recovery";
/** The record `{ oldDeviceId, restoredAt }`: the old device waits for the revocation. */
export const PENDING_REVOCATION = "pending-revocation";

const PROFILE = "profile";
const ME = "me";

export class RestoreError extends Error {
  constructor(readonly reason: "not-fresh" | "failed") {
    super(`Restore of the backup failed: ${reason}`);
    this.name = "RestoreError";
  }
}

export interface RestoreDeps {
  database: LocalDatabase;
  keyStore: KeyStore;
  clock: Pick<Clock, "nowMs">;
  identity: Pick<Identity, "ensureLocal" | "deviceId">;
}

/**
 * Replaces every value and every object key equal to `from` by `to`, deeply.
 * A text that only contains `from` (an HLC) stays; the input is not changed.
 */
export function replaceDeviceId(
  value: JsonValue,
  from: string,
  to: string,
): JsonValue {
  if (typeof value === "string") return value === from ? to : value;
  if (Array.isArray(value)) {
    return value.map((item) => replaceDeviceId(item, from, to));
  }
  if (value === null || typeof value !== "object") return value;
  const result: Record<string, JsonValue> = {};
  for (const [name, item] of Object.entries(value)) {
    Object.defineProperty(result, name === from ? to : name, {
      value: replaceDeviceId(item, from, to),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return result;
}

/** The operation: what it works with and what it wrote, to take it back on an error. */
interface Run {
  deps: RestoreDeps;
  records: { collection: string; id: string }[];
  oldKeyStored: boolean;
}

async function putRecord(
  run: Run,
  collection: string,
  id: string,
  value: JsonValue,
): Promise<void> {
  run.records.push({ collection, id });
  await run.deps.database.put(collection, id, value);
}

async function importCollections(
  run: Run,
  snapshot: Snapshot,
  newId: string,
  pinDecision: PinDecision,
): Promise<void> {
  const from = snapshot.device?.deviceId ?? null;
  const convert = (value: JsonValue) =>
    from === null ? value : replaceDeviceId(value, from, newId);
  let profile: JsonValue | null = null;
  for (const [collection, records] of Object.entries(snapshot.collections)) {
    for (const { id, value } of records) {
      if (collection === PROFILE && id === ME) {
        profile = convert(value);
      } else {
        await putRecord(run, collection, id, convert(value));
      }
    }
  }
  if (profile !== null) {
    const value = { ...(profile as Record<string, JsonValue>), pinDecision };
    await putRecord(run, PROFILE, ME, value);
  }
}

async function storeRecoveryState(
  run: Run,
  device: NonNullable<Snapshot["device"]>,
): Promise<void> {
  run.oldKeyStored = true;
  await run.deps.keyStore.set(
    OLD_SIGNING_KEY,
    base64urlDecode(device.signingPrivateKey),
  );
  await putRecord(run, RECOVERY_COLLECTION, PENDING_REVOCATION, {
    oldDeviceId: device.deviceId,
    restoredAt: new Date(run.deps.clock.nowMs()).toISOString(),
  });
}

/** Removes only what this operation wrote; `clear()` would remove the database key too. */
async function rollback(run: Run): Promise<void> {
  for (const { collection, id } of run.records) {
    await run.deps.database.delete(collection, id).catch(() => undefined);
  }
  if (run.oldKeyStored) {
    await run.deps.keyStore.delete(OLD_SIGNING_KEY).catch(() => undefined);
  }
}

/**
 * Writes the snapshot to the fresh database of the new phone (FR-REC-07): the
 * old device id becomes the new one, and the old signing key waits for the
 * revocation. The profile goes last, so an interrupted import shows the
 * onboarding again and the next try overwrites the same records.
 */
export async function restoreSnapshot(
  deps: RestoreDeps,
  snapshot: Snapshot,
  options: { pinDecision: PinDecision },
): Promise<void> {
  if ((await deps.database.get(PROFILE, ME)) !== null) {
    throw new RestoreError("not-fresh");
  }
  const run: Run = { deps, records: [], oldKeyStored: false };
  try {
    await deps.identity.ensureLocal();
    const newId = await deps.identity.deviceId();
    if (newId === null) throw new RestoreError("failed");
    await importCollections(run, snapshot, newId, options.pinDecision);
    if (snapshot.device !== null) {
      await storeRecoveryState(run, snapshot.device);
    }
  } catch {
    await rollback(run);
    throw new RestoreError("failed");
  }
}
