import type { ContentLibrary, DetailTopic } from "@parapka/content";
import { describe, expect, it, vi } from "vitest";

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
      personalData: () => Promise.resolve({ periodStarts: [], entries: [] }),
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

  it("passes the patterns and the quiet topics of the person's data", async () => {
    const input = await buildHintInput(deps(["cramps"]), context(7));
    expect(input?.personal).toEqual({ patterns: [], quietTopics: [] });
  });

  it("finds the patterns of three closed cycles", async () => {
    const own = deps(["cramps"]);
    const starts = ["2026-08-16", "2026-09-13", "2026-10-11", "2026-11-08"];
    own.cycle.personalData = () =>
      Promise.resolve({
        periodStarts: starts,
        entries: starts.slice(0, 3).map((start) => ({
          date: `${start.slice(0, 8)}${String(Number(start.slice(8)) + 8).padStart(2, "0")}`,
          energy: 3,
          mood: 3,
          tension: 3,
          tags: ["cramps"],
        })),
      });
    const input = await buildHintInput(own, context(7));
    expect(input?.personal?.patterns.length).toBeGreaterThan(0);
  });

  it("does not ask for the personal data without an allowed topic", async () => {
    const own = deps([]);
    const personalData = vi.spyOn(own.cycle, "personalData");
    const input = await buildHintInput(own, context(7));
    expect(personalData).not.toHaveBeenCalled();
    expect(input).not.toHaveProperty("personal");
  });
});
