import { base64urlEncode } from "@parapka/crypto";
import type { Clock } from "@parapka/domain";

import type { LocalDatabase, LocalRecord } from "../data/local-database";
import type { DeviceCredentials } from "../net/relay-client";
import { BACKED_UP_COLLECTIONS, SYNCED_BACKED_UP } from "./backup-collections";

export const SNAPSHOT_FORMAT = "parapka-backup";
export const SNAPSHOT_VERSION = 1;

export interface Snapshot {
  readonly format: typeof SNAPSHOT_FORMAT;
  readonly version: typeof SNAPSHOT_VERSION;
  /** ISO moment of the snapshot. */
  readonly createdAt: string;
  readonly device: {
    readonly deviceId: string;
    /** Base64url. */
    readonly signingPrivateKey: string;
  } | null;
  readonly collections: Readonly<Record<string, readonly LocalRecord[]>>;
}

const asPrivate = (record: LocalRecord): LocalRecord => ({
  id: record.id,
  value: { ...(record.value as Record<string, never>), shared: false },
});

/**
 * The private data of the person as bytes, for `sealBackup`. It reads only the
 * collections of `BACKED_UP`; the records of the synced ones are private copies.
 */
export async function createSnapshot(deps: {
  database: LocalDatabase;
  clock: Pick<Clock, "nowMs">;
  credentials: () => Promise<DeviceCredentials | null>;
}): Promise<Uint8Array> {
  const collections: Record<string, readonly LocalRecord[]> = {};
  for (const name of BACKED_UP_COLLECTIONS) {
    const records = await deps.database.list(name);
    if (records.length === 0) continue;
    collections[name] = SYNCED_BACKED_UP.includes(name)
      ? records.map(asPrivate)
      : records;
  }
  const credentials = await deps.credentials();
  const snapshot: Snapshot = {
    format: SNAPSHOT_FORMAT,
    version: SNAPSHOT_VERSION,
    createdAt: new Date(deps.clock.nowMs()).toISOString(),
    device:
      credentials === null
        ? null
        : {
            deviceId: credentials.deviceId,
            signingPrivateKey: base64urlEncode(credentials.signingPrivateKey),
          },
    collections,
  };
  return new TextEncoder().encode(JSON.stringify(snapshot));
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isRecord = (value: unknown): boolean =>
  isObject(value) && typeof value.id === "string" && "value" in value;

const isDevice = (device: unknown): boolean =>
  device === null ||
  (isObject(device) &&
    typeof device.deviceId === "string" &&
    device.deviceId !== "" &&
    typeof device.signingPrivateKey === "string");

const isCollections = (collections: unknown): boolean =>
  isObject(collections) &&
  Object.entries(collections).every(
    ([name, records]) =>
      BACKED_UP_COLLECTIONS.includes(name) &&
      Array.isArray(records) &&
      records.every(isRecord),
  );

const isSnapshot = (value: unknown): value is Snapshot =>
  isObject(value) &&
  value.format === SNAPSHOT_FORMAT &&
  value.version === SNAPSHOT_VERSION &&
  typeof value.createdAt === "string" &&
  !Number.isNaN(Date.parse(value.createdAt)) &&
  isDevice(value.device) &&
  isCollections(value.collections);

/** Reads the bytes of a snapshot; every defect gives the same error. */
export function parseSnapshot(bytes: Uint8Array): Snapshot {
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new Error("Invalid backup data");
  }
  if (!isSnapshot(value)) throw new Error("Invalid backup data");
  return value;
}
