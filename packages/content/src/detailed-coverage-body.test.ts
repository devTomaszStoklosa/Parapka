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

const topics = ["body_tenderness", "cramps", "energy_low"] as const;
const required = {
  body_tenderness: ["tenderness", "attention"],
  cramps: ["relief", "tenderness"],
  energy_low: ["relief", "space"],
} as const;

describe("detailed body topics", () => {
  it("has at least eight templates in three forms per topic", () => {
    expect(checkDetailedCoverage(library, topics, 8)).toEqual([]);
  });

  for (const topic of topics) {
    const entries = library.detailedTemplates.entries.filter(
      (entry) => entry.topic === topic,
    );

    it(`covers the required categories of ${topic}`, () => {
      for (const category of required[topic])
        expect(
          entries.filter((entry) => entry.category === category).length,
        ).toBeGreaterThanOrEqual(3);
    });

    it(`marks every ${topic} entry as detailed and unreviewed`, () => {
      expect(entries.length).toBeGreaterThan(0);
      for (const entry of entries) {
        expect(entry.tier).toBe("detailed");
        expect(entry.review).toBe("unreviewed");
      }
    });
  }
});
