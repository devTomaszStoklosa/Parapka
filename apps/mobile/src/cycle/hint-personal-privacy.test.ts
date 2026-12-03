import type { ContentLibrary, DetailTopic } from "@parapka/content";
import { afterEach, describe, expect, it, vi } from "vitest";

import { defaultConsent } from "../consent/consent-model";
import { createMemoryDatabase } from "../data/memory-database";
import {
  CYCLE,
  isRun,
  profile,
  SLOW,
  start,
  stoppers,
} from "../sync/wiring-test-support";
import { loadContent } from "./content";
import { type CycleService } from "./cycle-service";
import {
  decryptedEnvelopes,
  deliverToPartner,
  hintDeps,
  privacyClock,
  setupCycleDevice,
} from "./cycle-test-support";
import { createHintChoice } from "./hint-choice";
import { createHintGenerator } from "./hint-generator";
import { wireCycleHints } from "./wiring";

afterEach(() => {
  for (const stop of stoppers.splice(0)) stop();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const FORBIDDEN = [
  "pattern",
  "personalText",
  "quiet",
  "breast_tenderness",
  "body_tenderness",
  "desire",
  "templateId",
  "contentVersion",
  "topic",
  "hits",
  "cycles",
  "fromDay",
  "toDay",
  "axis",
  "signal",
];

/** Three closed cycles of 28 days; the tag is saved on the days 9–11 of each. */
const STARTS = ["2026-08-16", "2026-09-13", "2026-10-11"];

function addDays(date: string, days: number): string {
  const [year = 0, month = 0, day = 0] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10);
}

/** The cycles of the pattern, and the open one that starts on 2026-11-08. */
async function savePattern(cycle: CycleService, withEntries: boolean) {
  if (withEntries) {
    for (const startDate of STARTS) {
      for (const offset of [8, 9, 10]) {
        await cycle.saveWellbeing({
          date: addDays(startDate, offset),
          energy: 3,
          mood: 3,
          tension: 3,
          tags: ["breast_tenderness"],
          note: "private note",
        });
      }
    }
  }
  for (const [index, startDate] of [...STARTS, "2026-11-08"].entries()) {
    await cycle.savePeriod({
      id: `p${String(index)}`,
      startDate,
      endDate: addDays(startDate, 4),
    });
  }
}

describe("a hint made from a pattern", () => {
  it(
    "puts the same five fields on the wire and nothing of the pattern in the envelopes",
    async () => {
      const { set, cycle } = await setupCycleDevice();
      const wired = wireCycleHints({ ...set.platform, clock: privacyClock });
      await set.consent.save({
        ...defaultConsent({ ...profile, cycle: "yes" }),
        CYCLE_HINTS: true,
        CYCLE_DETAIL: true,
      });
      // Today, 2026-11-14, is the day 7 of the cycle: the day 9 is in two days.
      await cycle.deletePeriod("seed");
      await savePattern(cycle, true);
      await wired.detail.setTopic("body_tenderness", true);
      await vi.waitFor(async () => {
        const hint = await wired.hints.forDate("2026-11-16");
        expect(hint?.tier).toBe("detailed");
        expect(hint?.topic).toBe("body_tenderness");
      }, CYCLE);
      expect((await wired.hints.forDate("2026-11-14"))?.tier).toBe("basic");

      const sent = set.nextCall(
        (call) => call.startsWith("POST") && isRun(call),
      );
      start(set.controller);
      await sent;
      const contents = decryptedEnvelopes(set.sodium, set.postedBodies());
      const hints = contents
        .flatMap(
          (content) =>
            (
              JSON.parse(content) as {
                changes: { entity: string; fields?: Record<string, unknown> }[];
              }
            ).changes,
        )
        .filter(({ entity }) => entity === "Hint");
      for (const { fields } of hints) {
        expect(Object.keys(fields ?? {}).sort()).toEqual([
          "category",
          "forDate",
          "status",
          "text",
          "tier",
        ]);
      }
      expect(
        hints.map(
          ({ fields }) => (fields?.["tier"] as { value: string }).value,
        ),
      ).toContain("detailed");
      for (const content of contents) {
        for (const word of FORBIDDEN) expect(content).not.toContain(word);
      }

      const { received, dump } = await deliverToPartner(set);
      expect(await received.today()).not.toBeNull();
      for (const word of FORBIDDEN) expect(dump).not.toContain(word);
    },
    SLOW,
  );
});

async function generatorOf(topics: DetailTopic[]) {
  const database = createMemoryDatabase();
  // 2026-11-16 is the day 9 of the cycle that starts on 2026-11-08.
  const clock = { nowMs: () => new Date(2026, 10, 16, 12).getTime() };
  const { cycle, hints, profiles } = hintDeps(database, clock);
  await profiles.save({ ...profile, cycle: "yes" });
  const deps = {
    withdrawal: { add: () => Promise.resolve() },
    cycle,
    checkin: { hintCheckin: () => Promise.resolve(null) },
    hints,
    profiles,
    detail: {
      allowedTopics: () => Promise.resolve(topics),
      subscribe: () => () => undefined,
    },
    library: () => loadContent() as ContentLibrary,
  };
  return {
    cycle,
    hints,
    generator: createHintGenerator(deps),
    choice: createHintChoice(deps),
  };
}

describe("the generator with the patterns", () => {
  it("makes a detailed hint of the topic on the day of the pattern", async () => {
    const s = await generatorOf(["body_tenderness"]);
    await savePattern(s.cycle, true);
    await s.generator.refresh();
    const today = await s.hints.forDate("2026-11-16");
    expect(today?.tier).toBe("detailed");
    expect(today?.topic).toBe("body_tenderness");
  });

  it("makes a basic hint without the entries of the pattern", async () => {
    const s = await generatorOf(["body_tenderness"]);
    await savePattern(s.cycle, false);
    await s.generator.refresh();
    expect((await s.hints.forDate("2026-11-16"))?.tier).toBe("basic");
  });

  it("replaces and skips it like any hint, with candidates of allowed topics", async () => {
    const s = await generatorOf(["body_tenderness"]);
    await savePattern(s.cycle, true);
    await s.generator.refresh();
    const candidates = await s.choice.candidates("2026-11-16");
    const topics = new Map(
      (loadContent() as ContentLibrary).detailedTemplates.entries.map(
        (entry) => [entry.id, entry.topic],
      ),
    );
    for (const { templateId } of candidates) {
      if (topics.has(templateId)) {
        expect(topics.get(templateId)).toBe("body_tenderness");
      }
    }
    const other = candidates[1];
    expect(other).toBeDefined();
    expect(await s.choice.choose("2026-11-16", other?.templateId ?? "")).toBe(
      true,
    );
    expect((await s.hints.forDate("2026-11-16"))?.templateId).toBe(
      other?.templateId,
    );
    expect(await s.choice.skip("2026-11-16")).toBe(true);
    expect((await s.hints.forDate("2026-11-16"))?.status).toBe("skipped");
  });
});
