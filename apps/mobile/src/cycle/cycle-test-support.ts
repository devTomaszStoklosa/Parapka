import { decryptEnvelope, type Sodium } from "@parapka/crypto";
import { createUuid7Generator } from "@parapka/domain";
import type { Envelope } from "@parapka/protocol";

import { vi } from "vitest";

import { defaultConsent } from "../consent/consent-model";
import { createCycleSettingsRepository } from "../data/cycle-settings";
import { createMemoryDatabase } from "../data/memory-database";
import { createProfileRepository } from "../data/profile-repository";
import { createPairRepository } from "../pairing/pair-repository";
import { createMemoryKeyStore } from "../platform/memory-key-store";
import { base64Decode } from "../sync/base64";
import { createHandlerRegistry } from "../sync/handler-registry";
import { createSyncEngine } from "../sync/sync-engine";
import { createMemoryRelay } from "../sync/transport";
import { keys, profile, setup } from "../sync/wiring-test-support";
import { createCycleRepository } from "./cycle-repository";
import { createCycleService } from "./cycle-service";
import { createHintRepository, HINTS } from "./hint-repository";
import { createHintHandler } from "./hint-sync";
import {
  createReceivedHintRepository,
  RECEIVED,
} from "./received-hint-repository";
import { createWellbeingRepository } from "./wellbeing-repository";
import { wireCycle } from "./wiring";

/**
 * The plaintext JSON of the envelopes that the device sent to the relay,
 * decrypted with the key of the pair. `bodies` are the request bodies that
 * `setup().postedBodies()` collects.
 */
export function decryptedEnvelopes(
  sodium: Sodium,
  bodies: readonly string[],
): string[] {
  return bodies.map((body) => {
    const { envelope } = JSON.parse(body) as { envelope: Envelope };
    const { nonce, ciphertext, ...fields } = envelope;
    const plaintext = decryptEnvelope(sodium, keys.sendKey, fields, {
      nonce: base64Decode(nonce),
      ciphertext: base64Decode(ciphertext),
    });
    return new TextDecoder().decode(plaintext);
  });
}

/** The stopped clock of the privacy tests: 2026-11-14. */
export const privacyClock = {
  nowMs: () => new Date(2026, 10, 14, 12).getTime(),
};

/**
 * A paired device with the cycle profile and the consent for the hints. Stubs
 * `localStorage`; the caller restores the globals.
 */
export async function setupCycleDevice() {
  const storage = { getItem: vi.fn(() => null), setItem: vi.fn() };
  vi.stubGlobal("localStorage", storage);
  const set = await setup();
  const cycleProfile = { ...profile, cycle: "yes" } as const;
  await set.profiles.save(cycleProfile);
  await createCycleSettingsRepository(set.platform.database).save({
    unknown: false,
    lastPeriodStart: "2026-09-03",
    cycleLength: 28,
    periodLength: 5,
  });
  await set.pair();
  await set.consent.save({
    ...defaultConsent(cycleProfile),
    CYCLE_HINTS: true,
  });
  return {
    set,
    storage,
    cycle: wireCycle({ ...set.platform, clock: privacyClock }),
  };
}

export const COLLECTIONS = [
  RECEIVED,
  HINTS,
  "sync-state",
  "sync-applied",
  "sync-held",
  "sync-errors",
  "pair",
  "partner-profile",
];

// B has no cycle: its engine takes the envelopes of A with a hint handler.
export async function receiver(
  sodium: Parameters<typeof createSyncEngine>[0]["sodium"],
) {
  const database = createMemoryDatabase();
  const pairs = createPairRepository(database, createMemoryKeyStore());
  await pairs.savePending(
    {
      pairMailboxId: "mailbox-1",
      deviceId: "me",
      signingPublicKey: "s",
      agreementPublicKey: "a",
    },
    { sendKey: keys.receiveKey, receiveKey: keys.sendKey },
  );
  await pairs.confirm();
  const relay = createMemoryRelay();
  const today = () => "2026-11-14";
  const received = createReceivedHintRepository({ database, today });
  const registry = createHandlerRegistry();
  registry.register(
    createHintHandler({
      hints: hintDeps(database, privacyClock).hints,
      received,
      today,
    }),
  );
  const engine = createSyncEngine({
    database,
    pairs,
    identity: { deviceId: () => Promise.resolve("device-b") },
    sodium,
    clock: privacyClock,
    transport: relay.connect("device-b"),
    registry,
  });
  return { database, received, engine, partner: relay.connect("me") };
}

/**
 * Sends the posted envelopes of the device to a receiving partner and returns
 * the partner and the dump of all their collections.
 */
export async function deliverToPartner(
  set: Awaited<ReturnType<typeof setupCycleDevice>>["set"],
) {
  const received = await receiver(set.sodium);
  for (const body of set.postedBodies()) {
    const { envelope } = JSON.parse(body) as { envelope: never };
    await received.partner.send(envelope);
  }
  await received.engine.pull();
  const dump = JSON.stringify(
    await Promise.all(COLLECTIONS.map((name) => received.database.list(name))),
  );
  return { received: received.received, dump };
}

/** The cycle service, the hint repository and the profiles of one database. */
export function hintDeps(
  database: ReturnType<typeof createMemoryDatabase>,
  clock: { nowMs: () => number },
) {
  let counter = 0;
  return {
    cycle: createCycleService({
      clock,
      repository: createCycleRepository(database),
      wellbeing: createWellbeingRepository(database),
    }),
    hints: createHintRepository({
      database,
      newId: createUuid7Generator({
        clock,
        random: { bytes: (length) => new Uint8Array(length).fill(++counter) },
      }),
    }),
    profiles: createProfileRepository(database),
  };
}
