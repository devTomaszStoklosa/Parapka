import type { DetailTopic } from "@parapka/content";
import { decryptEnvelope } from "@parapka/crypto";
import type { GeneratedHint } from "@parapka/domain";
import type { ContentChange, Envelope } from "@parapka/protocol";
import { expect, it } from "vitest";

import { base64Decode } from "../sync/base64";
import { createHandlerRegistry } from "../sync/handler-registry";
import { createPairedDevices, type Device } from "../sync/sync-test-support";
import { createHintHandler } from "./hint-sync";
import { addDays, createHintRepository } from "./hint-repository";
import {
  createHintWithdrawalHandler,
  createWithdrawalQueue,
} from "./hint-withdrawal";
import { createReceivedHintRepository } from "./received-hint-repository";

const DAY = "2026-11-14";

const hint = (
  offset: number,
  topic?: DetailTopic,
  text = `Dzień ${String(offset)}`,
): GeneratedHint => ({
  templateId: `t${String(offset)}`,
  contentVersion: 3,
  category: "relief",
  date: addDays(DAY, offset),
  text,
  tier: topic ? "detailed" : "basic",
  ...(topic && { topic }),
});

type Phone = ReturnType<typeof phone>;

/** A device with the hints, the withdrawal command and a wrapped `send`. */
function phone(device: Device) {
  const flags = { topics: [] as DetailTopic[] };
  const sent: Envelope[] = [];
  let counter = 0;
  const hints = createHintRepository({
    database: device.database,
    newId: () => `${device.id}-h${String(++counter)}`,
  });
  const received = createReceivedHintRepository({
    database: device.database,
    today: () => DAY,
  });
  const queue = createWithdrawalQueue(device.database);
  const registry = createHandlerRegistry();
  registry.register(
    createHintWithdrawalHandler({
      database: device.database,
      today: () => DAY,
      consent: { isShared: () => Promise.resolve(true) },
      pause: { isPaused: () => Promise.resolve(false) },
      hints,
      received,
      detail: {
        allowedTopics: () => Promise.resolve(flags.topics),
        subscribe: () => () => undefined,
      },
    }),
  );
  registry.register(createHintHandler({ hints, received, today: () => DAY }));
  device.restart({
    registry,
    transport: {
      ...device.transport,
      send: (envelope) => {
        sent.push(envelope);
        return device.transport.send(envelope);
      },
    },
  });
  /** What the generator does on a change of the settings. */
  const settle = async (topics: DetailTopic[]) => {
    flags.topics = topics;
    const dropped = await hints.dropTopics(topics);
    await queue.add(dropped);
  };
  return { device, flags, sent, hints, received, settle };
}

async function pair() {
  const devices = await createPairedDevices();
  const a = phone(devices.a);
  const b = phone(devices.b);
  const open = (envelope: Envelope) => {
    const { nonce, ciphertext, ...header } = envelope;
    const key = devices.a.keys.sendKey;
    const bytes = decryptEnvelope(devices.sodium, key, header, {
      nonce: base64Decode(nonce),
      ciphertext: base64Decode(ciphertext),
    });
    const body = JSON.parse(new TextDecoder().decode(bytes)) as {
      changes: ContentChange[];
    };
    return body.changes;
  };
  const commandsOf = (from: Phone) =>
    from.sent
      .flatMap(open)
      .filter((change) => change.entity === "HintWithdrawal");
  /** Detailed cramps (-3, 0), a basic one (-2), detailed sleep (-1), a basic one (1). */
  const fill = async () => {
    a.flags.topics = ["cramps", "sleep"];
    await a.hints.put(hint(-3, "cramps"));
    await a.hints.put(hint(-2));
    await a.hints.put(hint(-1, "sleep"));
    await a.hints.put(hint(0, "cramps"));
    await a.hints.put(hint(1));
    await run(a, b);
  };
  return { a, b, commandsOf, fill };
}

const run = async (from: Phone, to: Phone) => {
  await from.device.engine.push();
  await to.device.engine.pull();
};

const texts = async (on: Phone) => {
  const rows = await on.device.database.list("cycle-hints-received");
  const found = rows.map((row) => /Dzień -?\d/.exec(JSON.stringify(row.value)));
  return found.map((match) => match?.[0] ?? "").sort();
};

it("takes back only the hints of the topic that was turned off, in the whole history", async () => {
  const { a, b, commandsOf, fill } = await pair();
  await fill();
  expect(await texts(b)).toHaveLength(5);

  await a.settle(["sleep"]);
  await run(a, b);
  expect(await texts(b)).toEqual(["Dzień -1", "Dzień -2", "Dzień 1"]);
  expect(await a.hints.forDate(addDays(DAY, -1))).toMatchObject({
    text: "Dzień -1",
  });
  expect(await a.hints.forDate(DAY)).toBeNull();

  // Sent once: the next sync sends nothing more.
  const count = a.sent.length;
  await run(a, b);
  expect(a.sent).toHaveLength(count);
  const [command] = commandsOf(a);
  expect(command).toEqual({
    entity: "HintWithdrawal",
    id: "hints",
    op: "upsert",
    fields: {
      ids: {
        value: ["device-a-h1", "device-a-h4"],
        hlc: expect.any(String) as string,
      },
    },
  });
});

it("takes back every detailed hint with one command that names no id", async () => {
  const { a, b, commandsOf, fill } = await pair();
  await fill();
  await a.settle([]);
  await run(a, b);
  expect(await texts(b)).toEqual(["Dzień -2", "Dzień 1"]);
  expect(commandsOf(a)).toEqual([
    {
      entity: "HintWithdrawal",
      id: "hints",
      op: "upsert",
      fields: {
        tier: { value: "detailed", hlc: expect.any(String) as string },
      },
    },
  ]);
  const count = a.sent.length;
  await run(a, b);
  expect(a.sent).toHaveLength(count);
});

it("sends nothing when the hints never left the phone", async () => {
  const { a, b, commandsOf } = await pair();
  a.flags.topics = ["cramps"];
  await a.hints.put(hint(0, "cramps"));
  await a.settle(["sleep"]);
  await run(a, b);
  expect(commandsOf(a)).toEqual([]);
  expect(await a.hints.forDate(DAY)).toBeNull();
});

it("still takes the hints back when the topics return before the sync", async () => {
  const { a, b, fill } = await pair();
  await fill();
  await a.settle([]);
  await a.settle(["cramps", "sleep"]);
  await run(a, b);
  expect(await texts(b)).toEqual(["Dzień -2", "Dzień 1"]);
});
