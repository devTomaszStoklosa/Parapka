/// <reference types="vite/client" />
import { generateHints } from "@parapka/domain";
import { describe, expect, it } from "vitest";
import { checkPersonalCoverage } from "./forbidden-detailed.js";
import { loadLibrary } from "./library.js";
import { DETAIL_TOPICS, GRAMMATICAL_FORMS } from "./types.js";

const files = import.meta.glob<unknown>(
  ["../../../content/**/*.json", "!../../../content/forbidden-phrases.json"],
  { eager: true, import: "default" },
);
const raw = import.meta.glob<string>(
  "../../../content/hint-templates-detailed-*.json",
  { eager: true, query: "?raw", import: "default" },
);

const result = loadLibrary(files);
if (!result.ok) throw new Error("the content library does not load");
const { library } = result;

const required = {
  body_tenderness: ["tenderness", "attention"],
  cramps: ["relief", "tenderness"],
  energy_low: ["relief", "space"],
  sleep: ["relief", "space"],
  mood_sensitivity: ["attention", "tenderness", "space"],
  intimacy: ["tenderness", "appreciation", "attention"],
} as const;
const starts = {
  feminine: "U niej ",
  masculine: "U niego ",
  neutral: "U tej osoby ",
} as const;
const noPressure = ["bez oczekiwań", "bez presji", "„nie” jest w porządku"];

describe("personal wording of the detailed templates", () => {
  it("has at least four templates with personalText per topic", () => {
    expect(checkPersonalCoverage(library, DETAIL_TOPICS, 4)).toEqual([]);
  });

  it("keeps every file of the detailed templates within 300 lines", () => {
    expect(Object.keys(raw)).toHaveLength(DETAIL_TOPICS.length);
    for (const text of Object.values(raw))
      expect(text.split("\n").length).toBeLessThanOrEqual(300);
  });

  for (const topic of DETAIL_TOPICS) {
    const entries = library.detailedTemplates.entries.filter(
      (entry) => entry.topic === topic,
    );
    const personal = entries.filter((entry) => entry.personalText);

    it(`covers the categories of the pattern rule of ${topic}`, () => {
      for (const category of required[topic])
        expect(
          personal.filter((entry) => entry.category === category).length,
        ).toBeGreaterThanOrEqual(1);
    });

    it(`writes the personal forms of ${topic} in the right voice`, () => {
      for (const entry of personal)
        for (const form of GRAMMATICAL_FORMS) {
          const text = entry.personalText?.[form] ?? "";
          expect(text.startsWith(starts[form])).toBe(true);
          expect(text).toMatch(/zwykle|zazwyczaj/);
          expect(text).not.toBe(entry.text[form]);
        }
    });

    it(`keeps status, tier and unique ids of ${topic}`, () => {
      for (const entry of entries) {
        expect(entry.tier).toBe("detailed");
        expect(entry.review).toBe("unreviewed");
      }
      const ids = library.detailedTemplates.entries.map((entry) => entry.id);
      expect(new Set(ids).size).toBe(ids.length);
    });
  }

  it("adds a note without pressure to every personal form of intimacy", () => {
    const personal = library.detailedTemplates.entries.filter(
      (entry) => entry.topic === "intimacy" && entry.personalText,
    );
    for (const entry of personal)
      for (const form of GRAMMATICAL_FORMS) {
        const text = (entry.personalText?.[form] ?? "").toLowerCase();
        expect(noPressure.some((note) => text.includes(note))).toBe(true);
      }
    const sexual = personal.filter((entry) =>
      GRAMMATICAL_FORMS.some((form) =>
        entry.personalText?.[form].toLowerCase().includes("seks"),
      ),
    );
    expect(sexual.length).toBeLessThanOrEqual(personal.length / 2);
  });

  it("words a hint from a pattern personally and a plain one otherwise", () => {
    const estimate = {
      phase: "follicular" as const,
      isIrregular: false,
      confidence: "normal" as const,
      overdue: false,
      cycleDay: 9,
      daysToNext: 20,
      isEstimate: true as const,
    };
    const input = {
      today: "2027-03-10",
      days: [
        {
          date: "2027-03-11",
          estimate,
        },
      ],
      entries: [],
      pastHints: [],
      form: "feminine" as const,
      rules: library.engineRules.entries,
      templates: library.detailedTemplates.entries,
      contentVersion: library.detailedTemplates.contentVersion,
      allowedTopics: ["cramps" as const],
    };
    const patterns = [
      {
        signal: "cramps" as const,
        axis: "start" as const,
        fromDay: 9,
        toDay: 11,
        cycles: 3,
        hits: 3,
      },
    ];
    const withPattern = generateHints({ ...input, personal: { patterns } });
    expect(withPattern[0]?.text.startsWith("U ")).toBe(true);
    const plain = generateHints({
      ...input,
      days: [
        {
          date: "2027-03-11",
          estimate: {
            ...estimate,
            phase: "menstruation" as const,
          },
        },
      ],
    });
    const cramps = library.detailedTemplates.entries.filter(
      (entry) => entry.topic === "cramps",
    );
    expect(plain.length).toBeGreaterThan(0);
    expect(plain[0]?.text.startsWith("U ")).toBe(false);
    expect(cramps.map((entry) => entry.text.feminine)).toContain(
      plain[0]?.text,
    );
  });
});
