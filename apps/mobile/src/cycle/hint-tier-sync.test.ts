import { decryptEnvelope } from "@parapka/crypto";
import type { GeneratedHint } from "@parapka/domain";
import type { ContentChange, Envelope } from "@parapka/protocol";
import { expect, it } from "vitest";

import { base64Decode } from "../sync/base64";
import { createHandlerRegistry } from "../sync/handler-registry";
import { createPairedDevices, type Device } from "../sync/sync-test-support";
import { createHintHandler } from "./hint-sync";
import { createHintRepository } from "./hint-repository";
import {
  createReceivedHintRepository,
  RECEIVED,
} from "./received-hint-repository";

const DAY = "2026-11-14";

const hint = (
  text: string,
  tier?: GeneratedHint["tier"],
  date = DAY,
): GeneratedHint => ({
  templateId: `t-${text}`,
  contentVersion: 3,
  category: "relief",
  date,
  text,
  ...(tier && { tier }),
});

// A device with a hint handler; it also records what it sends.
function connect(device: Device, sent: Envelope[]) {
  let counter = 0;
  const hints = createHintRepository({
    database: device.database,
    newId: () => `${device.id}-h${String(++counter)}`,
  });
  const received = createReceivedHintRepository({
    database: device.database,
    today: () => DAY,
  });
  const registry = createHandlerRegistry();
  registry.register(createHintHandler({ hints, received, today: () => DAY }));
  device.restart({
    registry,
    isShared: () => true,
    isPaused: () => false,
    transport: {
      ...device.transport,
      send: (envelope) => {
        sent.push(envelope);
        return device.transport.send(envelope);
      },
    },
  });
  return { hints, received };
}

async function pair() {
  const { a, b, sodium } = await createPairedDevices();
  const sent: Envelope[] = [];
  const own = connect(a, sent);
  const partner = connect(b, []);
  const sync = async () => {
    await a.engine.push();
    await b.engine.pull();
  };
  const plain = () =>
    sent.map((envelope) => {
      const { nonce, ciphertext, ...fields } = envelope;
      return new TextDecoder().decode(
        decryptEnvelope(sodium, a.keys.sendKey, fields, {
          nonce: base64Decode(nonce),
          ciphertext: base64Decode(ciphertext),
        }),
      );
    });
  return { own, partner, sync, sent, plain, database: b.database };
}

it("gives the partner the tier of each hint and keeps it in the state", async () => {
  const { own, partner, sync, plain, database } = await pair();
  await own.hints.put(hint("Szczegółowa", "detailed"));
  await own.hints.put(hint("Podstawowa", undefined, "2026-11-13"));
  await sync();
  const changes = plain().flatMap(
    (content) => (JSON.parse(content) as { changes: ContentChange[] }).changes,
  );
  expect(changes).toHaveLength(2);
  for (const change of changes) {
    const fields = change.op === "upsert" ? change.fields : {};
    expect(Object.keys(fields).sort()).toEqual([
      "category",
      "forDate",
      "status",
      "text",
      "tier",
    ]);
  }
  expect(await partner.received.today()).toMatchObject({ tier: "detailed" });
  expect(await partner.received.history()).toMatchObject([{ tier: "basic" }]);
  expect(JSON.stringify(await database.list(RECEIVED))).toContain("detailed");
});

it("keeps the tier on a skip and changes it on a replace both ways", async () => {
  const { own, partner, sync } = await pair();
  await own.hints.put(hint("Szczegółowa", "detailed"));
  await sync();
  await own.hints.setStatus(DAY, "skipped");
  await sync();
  expect(await partner.received.today()).toMatchObject({
    status: "skipped",
    text: "Szczegółowa",
    tier: "detailed",
  });
  await own.hints.replace(hint("Podstawowa"));
  await sync();
  expect(await partner.received.today()).toMatchObject({ tier: "basic" });
  await own.hints.replace(hint("Znowu szczegółowa", "detailed"));
  await sync();
  expect(await partner.received.today()).toMatchObject({
    text: "Znowu szczegółowa",
    tier: "detailed",
  });
});

it("hides the tier from the relay and adds under 0.5 KB for three hints", async () => {
  const { own, sync, sent, plain } = await pair();
  const tiers = ["detailed", "basic", "detailed"] as const;
  for (const [i, tier] of tiers.entries()) {
    const date = `2026-11-1${String(i)}`;
    await own.hints.put(hint(`Wskazówka ${String(i)}`, tier, date));
  }
  await sync();
  const body = JSON.stringify(sent);
  expect(body).not.toContain("tier");
  expect(body).not.toContain("detailed");
  const content = plain().join("");
  const without = content.replace(/"tier":\{[^}]*\},?/g, "");
  expect(content.length).toBeGreaterThan(without.length);
  expect(content.length - without.length).toBeLessThan(512);
});
