import { describe, expect, it } from "vitest";
import type { CyclePattern } from "./cycle-patterns";
import type { CyclePhase, CyclePhaseEstimate } from "./cycle-phase";
import type { DetailTopic } from "./hint-detail";
import {
  type EngineRule,
  type HintEngineInput,
  type HintTemplate,
  generateHints,
} from "./hint-engine";

const TODAY = "2027-03-10";
const DATE = "2027-03-11";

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

const TOPICS: DetailTopic[] = [
  "body_tenderness",
  "cramps",
  "energy_low",
  "sleep",
  "mood_sensitivity",
  "intimacy",
];

const templates: HintTemplate[] = [
  {
    id: "basic",
    category: "attention",
    text: { feminine: "basic f", masculine: "basic m", neutral: "basic n" },
  },
  ...TOPICS.map((topic) => ({
    id: `t-${topic}`,
    category: "relief" as const,
    tier: "detailed" as const,
    topic,
    text: {
      feminine: `${topic} f`,
      masculine: `${topic} m`,
      neutral: `${topic} n`,
    },
  })),
];

function rule(
  id: string,
  when: Record<string, unknown>,
  priority: number,
  topic?: DetailTopic,
): EngineRule {
  const categories = topic === undefined ? ["attention"] : ["relief"];
  return { id, when, categories, priority, topic } as EngineRule;
}

const rules: EngineRule[] = [
  rule("phase-follicular", { phase: "follicular" }, 5),
  rule("phase-menstruation", { phase: "menstruation" }, 5),
  rule("cal-cramps", { phase: "menstruation" }, 20, "cramps"),
  rule("cal-sleep", { phase: "luteal" }, 20, "sleep"),
  rule("data-sleep", { tagIncluded: "sleep" }, 10, "sleep"),
  ...TOPICS.map((topic) =>
    rule(`pattern-${topic}`, { pattern: true }, 12, topic),
  ),
  rule("pattern-no-topic", { pattern: true }, 99),
];

function pattern(
  signal: string,
  extra: Partial<CyclePattern> = {},
): CyclePattern {
  return {
    signal,
    axis: "start",
    fromDay: 9,
    toDay: 11,
    cycles: 3,
    hits: 3,
    ...extra,
  };
}

function input(
  est: CyclePhaseEstimate,
  extra: Partial<HintEngineInput> = {},
  date = DATE,
): HintEngineInput {
  return {
    today: TODAY,
    days: [{ date, estimate: est }],
    entries: [],
    pastHints: [],
    form: "feminine",
    rules,
    templates,
    contentVersion: 1,
    allowedTopics: TOPICS,
    ...extra,
  };
}

const first = (i: HintEngineInput) => generateHints(i)[0];
const tenderness = [pattern("breast_tenderness")];

describe("pattern rules", () => {
  it("gives a detailed hint from a pattern in a phase with no calendar rule", () => {
    const hint = first(
      input(estimate("follicular"), { personal: { patterns: tenderness } }),
    );
    expect(hint?.templateId).toBe("t-body_tenderness");
    expect(hint?.tier).toBe("detailed");
    expect(hint?.text).toBe("body_tenderness f");
    expect(first(input(estimate("follicular")))?.templateId).toBe("basic");
  });

  it("keeps the result of a hint free of any pattern field", () => {
    const hint = first(
      input(estimate("follicular"), { personal: { patterns: tenderness } }),
    );
    expect(Object.keys(hint ?? {}).sort()).toEqual([
      "category",
      "contentVersion",
      "date",
      "templateId",
      "text",
      "tier",
      "topic",
    ]);
  });

  it("trusts the start axis but not the end axis of a weak forecast", () => {
    const end = [
      pattern("breast_tenderness", { axis: "end", fromDay: 19, toDay: 21 }),
    ];
    for (const extra of [
      { confidence: "low" as const },
      { isIrregular: true },
      { overdue: true },
    ]) {
      const weak = estimate("follicular", extra);
      expect(
        first(input(weak, { personal: { patterns: tenderness } }))?.templateId,
      ).toBe("t-body_tenderness");
      expect(
        first(input(weak, { personal: { patterns: end } }))?.templateId,
      ).toBe("basic");
    }
    expect(
      first(input(estimate("follicular"), { personal: { patterns: end } }))
        ?.templateId,
    ).toBe("t-body_tenderness");
  });

  it("lets a data rule win over a pattern, and a pattern over the calendar", () => {
    const personal = { patterns: [pattern("cramps")] };
    const tagged = { entries: [{ date: TODAY, tags: ["sleep"] }], personal };
    expect(first(input(estimate("menstruation"), tagged))?.templateId).toBe(
      "t-sleep",
    );
    expect(first(input(estimate("luteal"), { personal }))?.templateId).toBe(
      "t-cramps",
    );
    expect(
      first(
        input(estimate("menstruation"), {
          personal: { patterns: [pattern("sleep")] },
        }),
      )?.templateId,
    ).toBe("t-sleep");
  });

  it("never changes anything without consent or without a matching topic", () => {
    const personal = { patterns: tenderness, quietTopics: TOPICS };
    for (const allowedTopics of [[], ["cramps" as const]]) {
      const est = estimate("follicular");
      expect(generateHints(input(est, { allowedTopics, personal }))).toEqual(
        generateHints(input(est, { allowedTopics })),
      );
    }
    const missing = input(estimate("follicular"), { personal });
    delete missing.allowedTopics;
    expect(first(missing)?.templateId).toBe("basic");
  });
});

describe("desire", () => {
  const high = [pattern("desire_high")];

  it("gives intimacy from a pattern when nothing suppresses it", () => {
    expect(
      first(input(estimate("follicular"), { personal: { patterns: high } }))
        ?.templateId,
    ).toBe("t-intimacy");
  });

  it("is muted by a low desire entry in the last 3 days", () => {
    const entries = [{ date: "2027-03-09", desire: 2 }];
    expect(
      first(
        input(estimate("follicular"), {
          entries,
          personal: { patterns: high },
        }),
      )?.templateId,
    ).toBe("basic");
  });

  it("is muted by a low desire pattern, which wins over a high one", () => {
    const patterns = [...high, pattern("desire_low")];
    expect(
      first(input(estimate("follicular"), { personal: { patterns } }))
        ?.templateId,
    ).toBe("basic");
    const calendar: EngineRule[] = [
      {
        id: "cal",
        when: { phase: "follicular" },
        categories: ["relief"],
        priority: 5,
        topic: "intimacy",
      },
    ];
    const low = { patterns: [pattern("desire_low")] };
    expect(
      first(input(estimate("follicular"), { rules: calendar }))?.templateId,
    ).toBe("t-intimacy");
    expect(
      first(input(estimate("follicular"), { rules: calendar, personal: low })),
    ).toBeUndefined();
  });
});

describe("quiet topics", () => {
  const dates = Array.from({ length: 30 }, (_, i) =>
    new Date(Date.UTC(2027, 3, 1 + i)).toISOString().slice(0, 10),
  );
  const count = (extra: Partial<HintEngineInput>): number =>
    dates.filter(
      (date) =>
        first(
          input(
            estimate("menstruation", { cycleDay: 2 }),
            { ...extra, today: date },
            date,
          ),
        )?.templateId === "t-cramps",
    ).length;
  const quiet = { patterns: [], quietTopics: ["cramps" as const] };

  it("shows the calendar hint on some days only", () => {
    const shown = count({ personal: quiet });
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThan(15);
    expect(count({})).toBe(30);
  });

  it("never thins a data rule or a pattern", () => {
    const tagged = {
      entries: dates.map((date) => ({ date, tags: ["cramps"] })),
    };
    const dataRules: EngineRule[] = [
      {
        id: "d",
        when: { tagIncluded: "cramps" },
        categories: ["relief"],
        priority: 1,
        topic: "cramps",
      },
    ];
    expect(count({ ...tagged, rules: dataRules, personal: quiet })).toBe(30);
    const withPattern = {
      patterns: [pattern("cramps", { fromDay: 1, toDay: 5 })],
      quietTopics: ["cramps" as const],
    };
    expect(count({ personal: withPattern })).toBe(30);
  });
});

describe("determinism", () => {
  it("is stable and rotates topics over the days", () => {
    const patterns = [pattern("cramps"), pattern("sleep")];
    const run = (list: CyclePattern[], date: string) =>
      first(
        input(estimate("follicular"), { personal: { patterns: list } }, date),
      )?.templateId;
    const dates = Array.from({ length: 20 }, (_, i) =>
      new Date(Date.UTC(2027, 3, 1 + i)).toISOString().slice(0, 10),
    );
    const forward = dates.map((d) => run(patterns, d));
    expect(dates.map((d) => run([...patterns].reverse(), d))).toEqual(forward);
    expect(new Set(forward)).toEqual(new Set(["t-cramps", "t-sleep"]));
  });
});
