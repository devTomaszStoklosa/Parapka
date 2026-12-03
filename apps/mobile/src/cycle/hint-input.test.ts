import type { ContentLibrary, DetailTopic } from "@parapka/content";
import { describe, expect, it } from "vitest";

import { loadContent } from "./content";
import { buildHintInput, type HintInputDeps } from "./hint-input";

const TODAY = "2026-11-08";
const estimate = {
  phase: "luteal",
  confidence: "normal",
  isIrregular: false,
  overdue: false,
  cycleDay: 20,
  daysToNext: 9,
};

const detailed = {
  id: "d-cramps",
  category: "relief",
  tier: "detailed",
  topic: "cramps",
  review: "approved",
  text: { feminine: "a", masculine: "b", neutral: "c" },
};

function library(detailedVersion: number): ContentLibrary {
  const base = loadContent() as ContentLibrary;
  return {
    ...base,
    hintTemplates: { ...base.hintTemplates, contentVersion: 3 },
    detailedTemplates: { contentVersion: detailedVersion, entries: [detailed] },
  } as ContentLibrary;
}

function deps(topics: DetailTopic[]): HintInputDeps {
  return {
    cycle: {
      phaseOn: () => Promise.resolve(estimate),
      wellbeingForHints: () =>
        Promise.resolve([{ date: TODAY, tags: ["cramps"], desire: 4 }]),
    },
    checkin: { hintCheckin: () => Promise.resolve(null) },
    hints: {
      forDate: () => Promise.resolve(null),
      range: () => Promise.resolve([]),
    },
    detail: { allowedTopics: () => Promise.resolve(topics) },
  } as unknown as HintInputDeps;
}

const context = (detailedVersion: number) =>
  ({
    today: TODAY,
    form: "feminine",
    library: library(detailedVersion),
  }) as const;

describe("buildHintInput with the detail settings", () => {
  it("passes the allowed topics, both template files and the larger version", async () => {
    const input = await buildHintInput(deps(["cramps"]), context(7));
    expect(input?.allowedTopics).toEqual(["cramps"]);
    const ids = input?.templates.map((template) => template.id);
    expect(ids).toContain("d-cramps");
    expect(ids).toHaveLength(
      context(7).library.hintTemplates.entries.length + 1,
    );
    expect(input?.contentVersion).toBe(7);
  });

  it("passes no topic without the consent", async () => {
    const input = await buildHintInput(deps([]), context(7));
    expect(input?.allowedTopics).toEqual([]);
  });

  it("takes the basic version when it is larger", async () => {
    const input = await buildHintInput(deps([]), context(1));
    expect(input?.contentVersion).toBe(3);
  });

  it("gives the tags and the desire of the entries", async () => {
    const input = await buildHintInput(deps(["cramps"]), context(7));
    expect(input?.entries).toEqual([
      { date: TODAY, tags: ["cramps"], desire: 4 },
    ]);
  });
});
