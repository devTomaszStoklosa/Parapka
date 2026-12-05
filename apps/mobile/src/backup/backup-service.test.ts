import { openBackup } from "@parapka/crypto";
import { describe, expect, it } from "vitest";

import { base64Decode } from "../sync/base64";
import {
  BACKUP_CONSENT_TEXT_VERSION,
  BACKUP_KEYS,
  BACKUP_STATE,
  BACKUP_CONSENT,
} from "./backup-store";
import { BACKUP_INTERVAL_MS, RETRY_AFTER_FAILURE_MS } from "./backup-service";
import {
  NOW,
  RECOVERY_KEY,
  SNAPSHOT,
  keysOf,
  setup,
  sodiumOf,
} from "./backup-test-support";

describe("enable", () => {
  it("keeps the keys and the consent and makes the first backup", async () => {
    const { service, puts } = await setup();
    expect(await service.enable(RECOVERY_KEY)).toBe("done");
    const status = await service.status();
    expect(status).toMatchObject({
      enabled: true,
      counter: 1,
      lastSuccessAtMs: NOW,
      lastFailure: null,
      consent: {
        consentedAt: new Date(NOW).toISOString(),
        textVersion: BACKUP_CONSENT_TEXT_VERSION,
      },
    });
    const keys = await keysOf();
    const [put] = puts;
    expect(put?.counter).toBe(1);
    expect(put?.publicKey).toBeTruthy();
    const opened = openBackup(await sodiumOf(), keys, {
      schemaVersion: put?.schemaVersion ?? 0,
      counter: put?.counter ?? 0,
      ciphertext: base64Decode(put?.ciphertext ?? ""),
    });
    expect(opened).toEqual(SNAPSHOT);
  });

  it("stays enabled when the first backup fails and runIfDue retries", async () => {
    const { service, clock, script, puts } = await setup();
    script.errors.push("network");
    expect(await service.enable(RECOVERY_KEY)).toBe("offline");
    expect((await service.status()).enabled).toBe(true);
    expect(await service.runIfDue()).toBe("skipped");
    clock.time += RETRY_AFTER_FAILURE_MS;
    expect(await service.runIfDue()).toBe("done");
    expect(puts.map((put) => put.counter)).toEqual([1, 1]);
  });

  it("refuses a second enable and changes nothing", async () => {
    const { service, puts } = await setup();
    await service.enable(RECOVERY_KEY);
    expect(await service.enable(RECOVERY_KEY)).toBe("failed");
    expect(puts).toHaveLength(1);
  });

  it("stores neither the recovery key nor anything else but the derived keys", async () => {
    const { service, database, keyStore } = await setup();
    await service.enable(RECOVERY_KEY);
    const entry = await keyStore.get(BACKUP_KEYS);
    expect(entry?.length).toBe(144);
    expect(Buffer.from(entry ?? []).includes(Buffer.from(RECOVERY_KEY))).toBe(
      false,
    );
    expect(await keyStore.get("other")).toBeNull();
    expect((await database.list(BACKUP_STATE)).map((r) => r.id)).toEqual([
      "state",
    ]);
    expect((await database.list(BACKUP_CONSENT)).map((r) => r.id)).toEqual([
      "current",
    ]);
    expect(JSON.stringify(await database.list(BACKUP_STATE))).not.toContain(
      "1,2,3",
    );
  });
});

describe("backupNow and runIfDue", () => {
  it("fails without keys", async () => {
    const { service } = await setup();
    expect(await service.backupNow()).toBe("failed");
    expect(await service.runIfDue()).toBe("skipped");
  });

  it("raises the counter and shares one request between parallel calls", async () => {
    const { service, puts } = await setup();
    await service.enable(RECOVERY_KEY);
    const results = await Promise.all([
      service.backupNow(),
      service.backupNow(),
    ]);
    expect(results).toEqual(["done", "done"]);
    expect(puts.map((put) => put.counter)).toEqual([1, 2]);
    expect((await service.status()).counter).toBe(2);
  });

  it("runs only after a day since the last success", async () => {
    const { service, clock, puts } = await setup();
    await service.enable(RECOVERY_KEY);
    clock.time += BACKUP_INTERVAL_MS - 1;
    expect(await service.runIfDue()).toBe("skipped");
    clock.time += 1;
    expect(await service.runIfDue()).toBe("done");
    expect(puts).toHaveLength(2);
  });

  it("makes a backup of more than 4 MiB too large", async () => {
    const { service, puts } = await setup(
      () => new Uint8Array(4 * 1024 * 1024),
    );
    expect(await service.enable(RECOVERY_KEY)).toBe("too-large");
    expect(puts).toHaveLength(0);
  });
});

describe("adopt", () => {
  it("sets keys and state from the relay and leaves the consent", async () => {
    const { service } = await setup();
    await service.adopt(RECOVERY_KEY, { counter: 7, updatedAt: 1234 });
    expect(await service.status()).toEqual({
      enabled: true,
      consent: null,
      counter: 7,
      lastSuccessAtMs: 1234,
      lastAttemptAtMs: 1234,
      lastFailure: null,
    });
  });
});
