import {
  deriveBackupKeys,
  formatRecoveryKey,
  sealBackup,
  type Sodium,
} from "@parapka/crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { createMemoryDatabase } from "../data/memory-database";
import { RelayError, type RelayErrorKind } from "../net/relay-error";
import { createWebSodium } from "../platform/web-sodium";
import { base64Encode } from "../sync/base64";
import { lookupBackup } from "./restore-source";
import { createSnapshot } from "./snapshot";

const NOW = Date.UTC(2026, 4, 1, 12, 0, 0);
const RECOVERY_KEY = Uint8Array.from({ length: 20 }, (_, i) => i + 1);
let sodium: Sodium;

beforeAll(async () => {
  sodium = await createWebSodium();
});

async function snapshotBytes(withProfile = true) {
  const database = createMemoryDatabase();
  if (withProfile) await database.put("profile", "me", { name: "Ala" });
  return createSnapshot({
    database,
    clock: { nowMs: () => NOW },
    credentials: () => Promise.resolve(null),
  });
}

/** A relay that holds `data` sealed with the key; `tweak` damages the response. */
async function setup(
  options: {
    data?: Uint8Array;
    tweak?: (r: Record<string, unknown>) => void;
    error?: RelayErrorKind | Error;
  } = {},
) {
  const keys = deriveBackupKeys(sodium, RECOVERY_KEY);
  const sealed = sealBackup(
    sodium,
    keys,
    options.data ?? (await snapshotBytes()),
    7,
  );
  const response: Record<string, unknown> = {
    schemaVersion: sealed.schemaVersion,
    counter: sealed.counter,
    ciphertext: base64Encode(sealed.ciphertext),
    updatedAt: NOW,
  };
  options.tweak?.(response);
  const { error } = options;
  const getBackup = vi.fn(() =>
    error === undefined
      ? Promise.resolve(response)
      : Promise.reject(
          typeof error === "string" ? new RelayError(error) : error,
        ),
  );
  const client = vi.fn(() => ({ getBackup }) as never);
  const lookup = (text = formatRecoveryKey(sodium, RECOVERY_KEY)) =>
    lookupBackup({ sodium, client }, text);
  return { lookup, client };
}

describe("lookupBackup", () => {
  it("opens the backup with the counter and time of the relay", async () => {
    const { lookup } = await setup();
    const found = await lookup(
      formatRecoveryKey(sodium, RECOVERY_KEY).toLowerCase(),
    );
    expect(found).toMatchObject({
      ok: true,
      backup: { counter: 7, updatedAt: NOW, recoveryKey: RECOVERY_KEY },
    });
    expect(found.ok && found.backup.snapshot.collections.profile).toEqual([
      { id: "me", value: { name: "Ala" } },
    ]);
  });

  it("rejects a bad key without building the client", async () => {
    const { lookup, client } = await setup();
    const text = formatRecoveryKey(sodium, RECOVERY_KEY);
    const wrong = text.slice(0, -1) + (text.endsWith("0") ? "1" : "0");
    expect(await lookup(wrong)).toEqual({ ok: false, error: "invalid-key" });
    expect(client).not.toHaveBeenCalled();
  });

  it.each([
    ["notFound", "not-found"],
    ["network", "offline"],
    ["server", "failed"],
  ] as const)("maps the relay error %s to %s", async (kind, error) => {
    const { lookup } = await setup({ error: kind });
    expect(await lookup()).toEqual({ ok: false, error });
  });

  it("maps a foreign error to failed", async () => {
    const { lookup } = await setup({ error: new Error("boom") });
    expect(await lookup()).toEqual({ ok: false, error: "failed" });
  });

  it.each([
    [
      "a changed ciphertext",
      {
        tweak: (r: Record<string, unknown>) => {
          const bytes = Uint8Array.from(atob(r.ciphertext as string), (c) =>
            c.charCodeAt(0),
          );
          bytes[100] = (bytes[100] ?? 0) ^ 1;
          r.ciphertext = base64Encode(bytes);
        },
      },
    ],
    [
      "a wrong counter",
      {
        tweak: (r: Record<string, unknown>) => {
          r.counter = 8;
        },
      },
    ],
    ["a bad format", { data: new TextEncoder().encode('{"x":1}') }],
  ])("reports %s as damaged", async (_name, options) => {
    const { lookup } = await setup(options);
    expect(await lookup()).toEqual({ ok: false, error: "damaged" });
  });

  it("reports a backup without the profile as damaged", async () => {
    const { lookup } = await setup({ data: await snapshotBytes(false) });
    expect(await lookup()).toEqual({ ok: false, error: "damaged" });
  });
});
