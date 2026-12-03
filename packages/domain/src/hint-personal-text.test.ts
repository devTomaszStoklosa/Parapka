import { describe, expect, it } from "vitest";
import type { CyclePattern } from "./cycle-patterns";
import type { CyclePhaseEstimate } from "./cycle-phase";
import {
  type EngineRule,
  type HintEngineInput,
  type HintTemplate,
  generateHints,
} from "./hint-engine";

const estimate: CyclePhaseEstimate = {
  phase: "follicular",
  isIrregular: false,
  confidence: "normal",
  overdue: false,
  cycleDay: 9,
  daysToNext: 20,
  isEstimate: true,
};

const forms = (text: string) => ({
  feminine: `${text} f`,
  masculine: `${text} m`,
  neutral: `${text} n`,
});

const detailed = (id: string, personal: boolean): HintTemplate => ({
  id,
  category: "relief",
  tier: "detailed",
  topic: "cramps",
  text: forms(`plain ${id}`),
  ...(personal && { personalText: forms(`personal ${id}`) }),
});

const patternRule = {
  id: "pattern-cramps",
  when: { pattern: true },
  categories: ["relief"],
  priority: 10,
  topic: "cramps",
} as EngineRule;
const calendarRule = {
  id: "cal-cramps",
  when: { phase: "follicular" },
  categories: ["relief"],
  priority: 10,
  topic: "cramps",
} as EngineRule;
const dataRule = {
  id: "data-cramps",
  when: { tagIncluded: "cramps" },
  categories: ["relief"],
  priority: 10,
  topic: "cramps",
} as EngineRule;

const patterns: CyclePattern[] = [
  {
    signal: "cramps",
    axis: "start",
    fromDay: 9,
    toDay: 11,
    cycles: 3,
    hits: 3,
  },
];

function run(
  rule: EngineRule,
  templates: HintTemplate[],
  extra: Partial<HintEngineInput> = {},
) {
  return generateHints({
    today: "2027-03-10",
    days: [{ date: "2027-03-11", estimate }],
    entries: [],
    pastHints: [],
    form: "neutral",
    rules: [rule],
    templates,
    contentVersion: 1,
    allowedTopics: ["cramps"],
    personal: { patterns },
    ...extra,
  })[0];
}

describe("personal wording", () => {
  it("uses personalText in the form of the person for a pattern rule", () => {
    expect(run(patternRule, [detailed("a", true)])?.text).toBe("personal a n");
    expect(
      run(patternRule, [detailed("a", true)], { form: "feminine" })?.text,
    ).toBe("personal a f");
  });

  it("uses the plain text when the template has no personalText", () => {
    expect(run(patternRule, [detailed("a", false)])?.text).toBe("plain a n");
  });

  it("prefers a template with personalText in a pattern rule", () => {
    const templates = ["a", "b", "c", "d", "e"].map((id) =>
      detailed(id, id === "d"),
    );
    expect(run(patternRule, templates)?.templateId).toBe("d");
  });

  it("never uses personalText for a calendar or a data rule", () => {
    const templates = [detailed("a", true)];
    expect(run(calendarRule, templates)?.text).toBe("plain a n");
    const entries = [{ date: "2027-03-10", tags: ["cramps"] }];
    expect(run(dataRule, templates, { entries })?.text).toBe("plain a n");
  });

  it("is the same as before for a library without personalText", () => {
    const templates = ["a", "b", "c"].map((id) => detailed(id, false));
    const withIt = run(patternRule, templates);
    const without = run(patternRule, templates, { personal: undefined });
    expect(withIt?.text).toMatch(/^plain [abc] n$/);
    expect(without).toBeUndefined();
  });

  it("leaves no trace of the personal wording in the result", () => {
    const hint = run(patternRule, [detailed("a", true)]);
    expect(Object.keys(hint ?? {}).sort()).toEqual([
      "category",
      "contentVersion",
      "date",
      "templateId",
      "text",
      "tier",
      "topic",
    ]);
    expect(hint?.tier).toBe("detailed");
  });
});
