import { afterEach, expect, it, vi } from "vitest";

import { wireCheckin } from "../checkin/wiring";
import {
  CYCLE,
  isRun,
  SLOW,
  start,
  stoppers,
} from "../sync/wiring-test-support";
import {
  COLLECTIONS,
  decryptedEnvelopes,
  privacyClock,
  receiver,
  setupCycleDevice,
} from "./cycle-test-support";
import { createHintRepository } from "./hint-repository";

afterEach(() => {
  for (const stop of stoppers.splice(0)) stop();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const FORBIDDEN = [
  "2026-10-04",
  "2026-11-01",
  "Boli mnie głowa",
  "Spaceru we dwoje",
  "menstruation",
  "follicular",
  "periovulatory",
  "luteal",
  "premenstrual",
  "energy",
  "mood",
  "tension",
  "tags",
  "note",
  "templateId",
  "contentVersion",
  "phase",
  "startDate",
];
it(
  "puts only the five fields of a hint on the wire and nothing of the cycle in the base of the partner",
  async () => {
    const { set, cycle } = await setupCycleDevice();
    await cycle.savePeriod({
      id: "p1",
      startDate: "2026-10-04",
      endDate: "2026-10-08",
    });
    await cycle.savePeriod({
      id: "p2",
      startDate: "2026-11-01",
      endDate: null,
    });
    await cycle.saveWellbeing({
      date: "2026-11-14",
      energy: 1,
      mood: 2,
      tension: 5,
      desire: 3,
      tags: ["headache"],
      note: "Boli mnie głowa",
    });
    await wireCheckin({ ...set.platform, clock: privacyClock }).checkin.submit({
      mood: 3,
      energy: 3,
      closeness: 3,
      need: "Spaceru we dwoje",
    });
    // The generator of the device makes the hints after the changes above.
    const own = createHintRepository({
      database: set.platform.database,
      newId: () => "unused",
    });
    await vi.waitFor(async () => {
      expect(await own.range("2026-11-14", "2026-11-16")).toHaveLength(3);
    }, CYCLE);

    const sent = set.nextCall((call) => call.startsWith("POST") && isRun(call));
    start(set.controller);
    await sent;

    const contents = decryptedEnvelopes(set.sodium, set.postedBodies());
    const changes = contents.flatMap(
      (content) =>
        (
          JSON.parse(content) as {
            changes: { entity: string; fields?: object }[];
          }
        ).changes,
    );
    const hints = changes.filter(({ entity }) => entity === "Hint");
    expect(hints).toHaveLength(3);
    for (const { fields } of hints) {
      expect(Object.keys(fields ?? {}).sort()).toEqual([
        "category",
        "forDate",
        "status",
        "text",
        "tier",
      ]);
    }
    for (const content of contents) {
      for (const word of FORBIDDEN) expect(content).not.toContain(word);
      expect(content).not.toContain("detailed");
    }
    // The relay sees only the encrypted bodies, so no field name or value.
    for (const body of set.postedBodies()) {
      expect(body).not.toContain("tier");
      expect(body).not.toContain("detailed");
    }

    const b = await receiver(set.sodium);
    for (const body of set.postedBodies()) {
      const { envelope } = JSON.parse(body) as { envelope: never };
      await b.partner.send(envelope);
    }
    await b.engine.pull();
    expect(await b.received.today()).not.toBeNull();
    const dump = JSON.stringify(
      await Promise.all(COLLECTIONS.map((name) => b.database.list(name))),
    );
    for (const word of FORBIDDEN) expect(dump).not.toContain(word);
    expect(dump).not.toContain("detailed");
  },
  SLOW,
);
