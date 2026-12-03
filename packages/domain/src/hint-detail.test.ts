/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";
import type { CyclePhase, CyclePhaseEstimate } from "./cycle-phase";
import { type DetailTopic, isCalendarReliable } from "./hint-detail";
import {
  type EngineRule,
  type HintCategory,
  type HintEngineInput,
  type HintTemplate,
  generateHints,
} from "./hint-engine";
import rulesFile from "../../../content/engine-rules.json";

const TODAY = "2027-03-10";
const CATEGORIES: HintCategory[] = [
  "relief",
  "tenderness",
  "attention",
  "space",
  "appreciation",
];
const TOPICS: DetailTopic[] = [
  "body_tenderness",
  "cramps",
  "energy_low",
  "sleep",
  "mood_sensitivity",
  "intimacy",
];

function estimate(
  phase: CyclePhase,
  extra: Partial<CyclePhaseEstimate> = {},
): CyclePhaseEstimate {
  return {
    phase,
    isIrregular: false,
    confidence: "normal",
    overdue: false,
    cycleDay: 9,
    daysToNext: 20,
    isEstimate: true,
    ...extra,
  };
}

const text = (id: string) => ({ feminine: id, masculine: id, neutral: id });

const templates: HintTemplate[] = [
  ...CATEGORIES.map((category) => ({
    id: `basic-${category}`,
    category,
    text: text(`basic-${category}`),
  })),
  ...TOPICS.flatMap((topic) =>
    [1, 2, 3, 4].map((n) => ({
      id: `${topic}-${String(n)}`,
      category: "relief" as const,
      tier: "detailed" as const,
      topic,
      text: text(`${topic}-${String(n)}`),
    })),
  ),
];

const rule = (
  id: string,
  when: Record<string, unknown>,
  topic?: DetailTopic,
  priority = 25,
): EngineRule => ({ id, when, categories: ["relief"], priority, topic });

const rules: EngineRule[] = [
  rule("phase-luteal", { phase: "luteal" }, undefined, 5),
  rule("phase-periovulatory", { phase: "periovulatory" }, undefined, 5),
  rule("cramps-tag", { source: "entry", tagIncluded: "cramps" }, "cramps"),
  rule(
    "breast-tag",
    { source: "entry", tagIncluded: "breast_tenderness" },
    "body_tenderness",
  ),
  rule("mood-low", { source: "entry", moodMax: 2 }, "mood_sensitivity", 21),
  rule("desire-high", { source: "entry", desireMin: 4 }, "intimacy"),
  rule("cal-luteal-sleep", { phase: "luteal" }, "sleep", 6),
  rule("cal-luteal-energy", { phase: "luteal" }, "energy_low", 6),
  rule("cal-ovulation", { phase: "periovulatory" }, "intimacy", 6),
];

const dayList = (dates: string[], extra?: Partial<CyclePhaseEstimate>) =>
  dates.map((date) => ({ date, estimate: estimate("luteal", extra) }));

function input(extra: Partial<HintEngineInput> = {}): HintEngineInput {
  return {
    today: TODAY,
    days: dayList(["2027-03-11"]),
    entries: [],
    pastHints: [],
    form: "feminine",
    rules,
    templates,
    contentVersion: 7,
    allowedTopics: TOPICS,
    ...extra,
  };
}

const topics = (extra: Partial<HintEngineInput>) =>
  generateHints(input(extra)).map((hint) => hint.topic);

describe("calendar reliability", () => {
  it("needs normal confidence, regularity and no overdue period", () => {
    expect(isCalendarReliable(estimate("luteal"))).toBe(true);
    expect(isCalendarReliable(estimate("luteal", { confidence: "low" }))).toBe(
      false,
    );
    expect(isCalendarReliable(estimate("luteal", { isIrregular: true }))).toBe(
      false,
    );
    expect(isCalendarReliable(estimate("luteal", { overdue: true }))).toBe(
      false,
    );
  });
});

describe("allowed topics (criterion 2)", () => {
  const entries = [
    { date: TODAY, tags: ["breast_tenderness"] },
    { date: TODAY, tags: ["cramps"] },
  ];

  it("never picks a topic without consent", () => {
    for (const day of ["2027-03-11", "2027-03-12", "2027-03-13"]) {
      const result = topics({
        allowedTopics: ["cramps"],
        entries: [entries[0] as (typeof entries)[0]],
        days: dayList([day]),
      });
      expect(result).not.toContain("body_tenderness");
    }
  });

  it("picks the topic of the tag with consent", () => {
    const result = generateHints(
      input({
        allowedTopics: ["cramps"],
        entries: [entries[1] as (typeof entries)[0]],
      }),
    );
    expect(result[0]?.topic).toBe("cramps");
    expect(result[0]?.templateId).toMatch(/^cramps-/);
  });

  it("falls back to a basic hint when nothing is allowed", () => {
    const result = generateHints(input({ allowedTopics: undefined, entries }));
    expect(result[0]?.templateId).toBe("basic-relief");
    expect(result[0]?.topic).toBeUndefined();
  });
});

describe("entries before the calendar (criterion 3)", () => {
  it("lets the entry rule win over the luteal rules", () => {
    const result = topics({ entries: [{ date: TODAY, tags: ["cramps"] }] });
    expect(result).toEqual(["cramps"]);
  });
});

describe("confidence gate (criterion 4)", () => {
  const states: Partial<CyclePhaseEstimate>[] = [
    { confidence: "low" },
    { isIrregular: true },
    { overdue: true },
  ];

  it.each(states)("gives a basic hint for %o", (state) => {
    const days = dayList(["2027-03-11"], state);
    expect(topics({ days })).toEqual([undefined]);
    const entries = [{ date: TODAY, tags: ["cramps"] }];
    expect(topics({ days, entries })).toEqual(["cramps"]);
  });
});

describe("no frequency limit (criterion 5)", () => {
  it("allows a detailed calendar hint the day after one", () => {
    const pastHints = [{ date: TODAY, templateId: "sleep-1" }];
    expect(topics({ pastHints })[0]).toBeDefined();
  });

  it("gives three detailed hints on three luteal days", () => {
    const days = dayList(["2027-03-11", "2027-03-12", "2027-03-13"]);
    const result = generateHints(input({ days }));
    expect(result.map((hint) => hint.topic).every(Boolean)).toBe(true);
    expect(new Set(result.map((hint) => hint.templateId)).size).toBe(3);
  });
});

describe("desire (criterion 6)", () => {
  const high = { date: TODAY, desire: 5 };

  it("mutes intimacy after a low desire in the last 3 days", () => {
    const entries = [{ date: "2027-03-08", desire: 2 }, high];
    expect(topics({ entries })).not.toContain("intimacy");
    const days = [{ date: "2027-03-11", estimate: estimate("periovulatory") }];
    expect(topics({ entries, days })).toEqual([undefined]);
  });

  it("gives intimacy for a high desire", () => {
    const entries = [{ date: "2027-03-08", desire: 3 }, high];
    expect(topics({ entries })).toEqual(["intimacy"]);
  });

  it("gives intimacy from the calendar only near ovulation", () => {
    const days = [{ date: "2027-03-11", estimate: estimate("periovulatory") }];
    expect(topics({ days })).toEqual(["intimacy"]);
    const unsure = [
      {
        date: "2027-03-11",
        estimate: estimate("periovulatory", { overdue: true }),
      },
    ];
    expect(topics({ days: unsure })).toEqual([undefined]);
    expect(topics({ entries: [{ date: TODAY, desire: 3 }] })).not.toContain(
      "intimacy",
    );
  });
});

describe("mood sensitivity (criterion 7)", () => {
  it("is not picked from the phase alone", () => {
    const only = { allowedTopics: ["mood_sensitivity" as const] };
    expect(topics(only)).toEqual([undefined]);
    expect(topics({ ...only, entries: [{ date: TODAY, mood: 1 }] })).toEqual([
      "mood_sensitivity",
    ]);
  });
});

describe("backward compatibility (criterion 1)", () => {
  it("ignores tags and desire and never returns a detailed template", () => {
    const entries = [{ date: TODAY, energy: 3, tags: ["cramps"], desire: 5 }];
    const plain = [{ date: TODAY, energy: 3 }];
    const result = generateHints(input({ entries, allowedTopics: undefined }));
    expect(result).toEqual(
      generateHints(input({ entries: plain, allowedTopics: undefined })),
    );
    expect(result.every((hint) => hint.topic === undefined)).toBe(true);
  });
});

describe("tier of the result", () => {
  it("is detailed for a detailed template", () => {
    const entries = [{ date: TODAY, tags: ["cramps"] }];
    const [hint] = generateHints(input({ entries }));
    expect(hint?.tier).toBe("detailed");
  });

  it("is basic for a template without tier", () => {
    const [hint] = generateHints(input({ allowedTopics: undefined }));
    expect(hint?.templateId).toBe("basic-relief");
    expect(hint?.tier).toBe("basic");
  });
});

describe("determinism and rotation (criterion 8)", () => {
  it("gives the same result for the same data", () => {
    expect(generateHints(input())).toEqual(generateHints(input()));
  });

  it("rotates topics over 20 days", () => {
    const seen = new Set<string | undefined>();
    for (let d = 0; d < 20; d += 1) {
      const date = new Date(Date.UTC(2027, 3, 1 + d))
        .toISOString()
        .slice(0, 10);
      const result = generateHints(
        input({ today: date, days: dayList([date]), templates }),
      );
      seen.add(result[0]?.topic);
    }
    expect(seen).toEqual(new Set(["sleep", "energy_low"]));
  });
});

describe("rules of the content library (criterion 10)", () => {
  it("gives every rule with a topic protocol categories", () => {
    const topical = rulesFile.entries.filter((entry) => "topic" in entry);
    expect(topical).toHaveLength(19);
    for (const entry of topical) {
      for (const category of entry.categories) {
        expect(CATEGORIES).toContain(category);
      }
    }
  });

  it("has six pattern rules of priority 12, one per topic, and the same content version", () => {
    const rules = rulesFile.entries.filter(({ id }) =>
      id.startsWith("detail-pattern-"),
    );
    expect(rules).toHaveLength(6);
    for (const rule of rules) {
      expect([rule.when, rule.priority]).toEqual([{ pattern: true }, 12]);
    }
    expect(
      new Set(rules.map((rule) => (rule as { topic: string }).topic)),
    ).toEqual(new Set(TOPICS));
    expect(rulesFile.contentVersion).toBe(4);
  });

  it("gives the pattern rules the topics and categories of the issue", () => {
    const table = {
      "detail-pattern-breast": "body_tenderness tenderness attention",
      "detail-pattern-cramps": "cramps relief tenderness",
      "detail-pattern-energy": "energy_low relief space",
      "detail-pattern-sleep": "sleep relief space",
      "detail-pattern-mood": "mood_sensitivity attention tenderness space",
      "detail-pattern-intimacy": "intimacy tenderness appreciation attention",
    };
    const actual = Object.fromEntries(
      rulesFile.entries
        .filter(({ id }) => id.startsWith("detail-pattern-"))
        .map((rule) => [
          rule.id,
          [(rule as { topic: string }).topic, ...rule.categories].join(" "),
        ]),
    );
    expect(actual).toEqual(table);
  });
});
