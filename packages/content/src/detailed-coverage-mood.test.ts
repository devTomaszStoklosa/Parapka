/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";
import { checkDetailedCoverage } from "./forbidden-detailed.js";
import { loadLibrary } from "./library.js";

const files = import.meta.glob<unknown>(
  ["../../../content/**/*.json", "!../../../content/forbidden-phrases.json"],
  { eager: true, import: "default" },
);

const result = loadLibrary(files);
if (!result.ok) throw new Error("the content library does not load");
const { library } = result;

const topics = ["sleep", "mood_sensitivity", "intimacy"] as const;
const required = {
  sleep: { relief: 3, space: 3 },
  mood_sensitivity: { attention: 3, tenderness: 3, space: 2 },
  intimacy: { tenderness: 3, appreciation: 3, attention: 2 },
} as const;
const noPressure = ["bez oczekiwań", "bez presji", "„nie” jest w porządku"];

describe("detailed sleep, mood and intimacy topics", () => {
  it("has at least eight templates in three forms per topic", () => {
    expect(checkDetailedCoverage(library, topics, 8)).toEqual([]);
  });

  it("keeps ids unique", () => {
    const ids = library.detailedTemplates.entries.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  for (const topic of topics) {
    const entries = library.detailedTemplates.entries.filter(
      (entry) => entry.topic === topic,
    );

    it(`covers the required categories of ${topic}`, () => {
      for (const [category, count] of Object.entries(required[topic]))
        expect(
          entries.filter((entry) => entry.category === category).length,
        ).toBeGreaterThanOrEqual(count);
    });

    it(`marks every ${topic} entry as detailed and unreviewed`, () => {
      expect(entries.length).toBeGreaterThan(0);
      for (const entry of entries) {
        expect(entry.tier).toBe("detailed");
        expect(entry.review).toBe("unreviewed");
      }
    });
  }

  it("adds a no-pressure note to every form of every intimacy template", () => {
    const entries = library.detailedTemplates.entries.filter(
      (entry) => entry.topic === "intimacy",
    );
    for (const entry of entries)
      for (const text of Object.values(entry.text))
        expect(noPressure.some((note) => text.includes(note))).toBe(true);
  });
});
