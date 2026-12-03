import type { ContentLibrary, DetailTopic } from "@parapka/content";
import { createUuid7Generator } from "@parapka/domain";
import { describe, expect, it, vi } from "vitest";

import { createMemoryDatabase } from "../data/memory-database";
import { createProfileRepository } from "../data/profile-repository";
import { profile } from "../sync/wiring-test-support";
import { loadContent } from "./content";
import { createCycleRepository } from "./cycle-repository";
import { createCycleService } from "./cycle-service";
import { createHintChoice } from "./hint-choice";
import { createHintGenerator } from "./hint-generator";
import { createHintRepository } from "./hint-repository";
import { createWellbeingRepository } from "./wellbeing-repository";

const template = (id: string, topic: string) => ({
  id,
  category: "relief",
  tier: "detailed",
  topic,
  review: "approved",
  text: {
    feminine: `${id} zrobiłaś`,
    masculine: `${id} zrobiłeś`,
    neutral: `${id} zrobiono`,
  },
});

/** A small detailed library: three templates of cramps and one of sleep. */
function library(): ContentLibrary {
  const base = loadContent() as ContentLibrary;
  return {
    ...base,
    detailedTemplates: {
      contentVersion: 9,
      entries: [
        template("d-cramps-1", "cramps"),
        template("d-cramps-2", "cramps"),
        template("d-cramps-3", "cramps"),
        template("d-sleep-1", "sleep"),
      ],
    },
  } as ContentLibrary;
}

async function setup(initial: DetailTopic[] = []) {
  const database = createMemoryDatabase();
  const clock = { nowMs: () => new Date(2026, 10, 8, 12).getTime() };
  const cycle = createCycleService({
    clock,
    repository: createCycleRepository(database),
    wellbeing: createWellbeingRepository(database),
  });
  let counter = 0;
  const hints = createHintRepository({
    database,
    newId: createUuid7Generator({
      clock,
      random: { bytes: (length) => new Uint8Array(length).fill(++counter) },
    }),
  });
  const profiles = createProfileRepository(database);
  await profiles.save({ ...profile, cycle: "yes" });
  const topics = { current: initial };
  const listeners = new Set<() => void>();
  const detail = {
    allowedTopics: () => Promise.resolve(topics.current),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const deps = {
    cycle,
    checkin: { hintCheckin: () => Promise.resolve(null) },
    hints,
    profiles,
    detail,
    library,
  };
  const generator = createHintGenerator(deps);
  const choice = createHintChoice(deps);
  await cycle.savePeriod({ id: "p1", startDate: "2026-11-01", endDate: null });
  const change = (next: DetailTopic[]) => {
    topics.current = next;
    for (const listener of listeners) listener();
  };
  const stored = () => hints.range("2026-11-08", "2026-11-10");
  return { cycle, generator, choice, hints, detail, change, stored };
}

const crampsEntry = (date: string) => ({
  date,
  energy: 3,
  mood: 3,
  tension: 3,
  tags: ["cramps" as const],
});

describe("detailed hints of the generator", () => {
  it("makes only basic hints without an allowed topic, even with the tag", async () => {
    const s = await setup();
    await s.cycle.saveWellbeing(crampsEntry("2026-11-08"));
    await s.generator.refresh();
    const stored = await s.stored();
    expect(stored).toHaveLength(3);
    for (const hint of stored) {
      expect(hint.tier).toBe("basic");
      expect(hint.templateId).not.toMatch(/^d-/);
    }
  });

  it("makes today's hint from the template of an allowed topic", async () => {
    const s = await setup(["cramps"]);
    await s.cycle.saveWellbeing(crampsEntry("2026-11-08"));
    await s.generator.refresh();
    const today = await s.hints.forDate("2026-11-08");
    expect(today?.tier).toBe("detailed");
    expect(today?.templateId).toMatch(/^d-cramps-/);
    expect(today?.text).toContain("zrobiłaś");
  });

  it("recomputes the next two days after a change of the settings, keeps today", async () => {
    const s = await setup();
    await s.cycle.saveWellbeing(crampsEntry("2026-11-08"));
    const stop = s.generator.start([s.detail]);
    await s.generator.refresh();
    const before = await s.stored();
    expect(before.every((hint) => hint.tier === "basic")).toBe(true);
    s.change(["cramps"]);
    await vi.waitFor(async () => {
      expect((await s.stored())[2]?.tier).toBe("detailed");
    });
    const after = await s.stored();
    stop();
    expect(after[0]).toEqual(before[0]);
    expect(after[1]?.tier).toBe("detailed");
  });

  it("has no frequency limit: three days in a row are detailed", async () => {
    const s = await setup(["cramps"]);
    await s.cycle.saveWellbeing(crampsEntry("2026-11-08"));
    await s.generator.refresh();
    const stored = await s.stored();
    expect(stored).toHaveLength(3);
    for (const hint of stored) expect(hint.tier).toBe("detailed");
  });

  it("offers only allowed topics as candidates and saves the chosen detailed one", async () => {
    const s = await setup(["cramps"]);
    await s.cycle.saveWellbeing(crampsEntry("2026-11-08"));
    await s.generator.refresh();
    const candidates = await s.choice.candidates("2026-11-08");
    expect(candidates).toHaveLength(3);
    const allowed = ["cramps"];
    const topicOf = new Map(
      library().detailedTemplates.entries.map((entry) => [
        entry.id,
        entry.topic,
      ]),
    );
    for (const candidate of candidates.filter((c) =>
      topicOf.has(c.templateId),
    )) {
      expect(allowed).toContain(topicOf.get(candidate.templateId));
    }
    const detailed = candidates.find((c) => c.templateId.startsWith("d-"));
    expect(detailed).toBeDefined();
    await s.choice.choose("2026-11-08", detailed?.templateId ?? "");
    const saved = await s.hints.forDate("2026-11-08");
    expect(saved?.tier).toBe("detailed");
    expect(saved?.text).toBe(detailed?.text);
  });
});
