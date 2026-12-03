import { describe, expect, it } from "vitest";
import type { CyclePattern, PatternEntry } from "./cycle-patterns";
import type { CyclePhaseEstimate } from "./cycle-phase";
import {
  computeQuietTopics,
  desireLowOn,
  isThinned,
  patternTopicsOn,
  personalInsight,
} from "./hint-personal";

function pattern(extra: Partial<CyclePattern>): CyclePattern {
  return {
    signal: "cramps",
    axis: "start",
    fromDay: 2,
    toDay: 4,
    cycles: 3,
    hits: 3,
    ...extra,
  };
}

function estimate(extra: Partial<CyclePhaseEstimate> = {}): CyclePhaseEstimate {
  return {
    phase: "menstruation",
    isIrregular: false,
    confidence: "normal",
    overdue: false,
    cycleDay: 3,
    daysToNext: 10,
    isEstimate: true,
    ...extra,
  };
}

const day = (offset: number): string =>
  new Date(Date.UTC(2026, 0, 1 + offset)).toISOString().slice(0, 10);

/** Four period starts 28 days apart: three finished cycles. */
const STARTS = [0, 28, 56, 84].map(day);

function entriesFor(
  count: number,
  extra: Partial<PatternEntry> = {},
  starts: number[] = [0, 28, 56],
): PatternEntry[] {
  return starts.flatMap((start) =>
    Array.from({ length: count }, (_, i) => ({
      date: day(start + i),
      energy: 3,
      mood: 3,
      tension: 2,
      tags: [],
      ...extra,
    })),
  );
}

describe("patternTopicsOn", () => {
  it("matches the start axis by the cycle day, even for a weak forecast", () => {
    const weak = estimate({ confidence: "low", isIrregular: true });
    expect(patternTopicsOn([pattern({})], weak)).toEqual(["cramps"]);
    expect(patternTopicsOn([pattern({})], estimate({ cycleDay: 5 }))).toEqual(
      [],
    );
    expect(patternTopicsOn([pattern({})], estimate({ cycleDay: 1 }))).toEqual(
      [],
    );
  });

  it("matches the end axis only for a reliable forecast", () => {
    const end = pattern({ axis: "end", fromDay: 1, toDay: 3 });
    expect(patternTopicsOn([end], estimate({ daysToNext: 2 }))).toEqual([
      "cramps",
    ]);
    expect(patternTopicsOn([end], estimate({ daysToNext: 4 }))).toEqual([]);
    expect(patternTopicsOn([end], estimate({ daysToNext: 0 }))).toEqual([]);
    for (const extra of [
      { confidence: "low" as const },
      { isIrregular: true },
      { overdue: true },
    ]) {
      expect(
        patternTopicsOn([end], estimate({ daysToNext: 2, ...extra })),
      ).toEqual([]);
    }
  });

  it("maps signals to topics and ignores the others", () => {
    const patterns = [
      "breast_tenderness",
      "fatigue",
      "headache",
      "cramps",
      "cramps",
    ].map((signal) => pattern({ signal }));
    expect(patternTopicsOn(patterns, estimate())).toEqual([
      "body_tenderness",
      "energy_low",
      "cramps",
    ]);
  });
});

describe("desireLowOn", () => {
  it("is true only for a low-desire pattern that covers the day", () => {
    const low = pattern({ signal: "desire_low" });
    expect(desireLowOn([low], estimate())).toBe(true);
    expect(desireLowOn([low], estimate({ cycleDay: 9 }))).toBe(false);
    expect(desireLowOn([pattern({ signal: "desire_high" })], estimate())).toBe(
      false,
    );
  });
});

describe("computeQuietTopics", () => {
  it("makes a topic quiet after 3 cycles with enough entries and no sign", () => {
    expect(
      computeQuietTopics({ periodStarts: STARTS, entries: entriesFor(5) }),
    ).toEqual([
      "body_tenderness",
      "cramps",
      "energy_low",
      "sleep",
      "mood_sensitivity",
    ]);
  });

  it("is not quiet with a sign in any of the 3 cycles", () => {
    const entries = [
      ...entriesFor(5),
      { ...entriesFor(1)[0], date: day(60), tags: ["cramps"] } as PatternEntry,
    ];
    const quiet = computeQuietTopics({ periodStarts: STARTS, entries });
    expect(quiet).not.toContain("cramps");
    expect(quiet).toContain("sleep");
  });

  it("counts the low values and the high desire as signs", () => {
    const entries = [
      ...entriesFor(5, { desire: 4 }),
      ...entriesFor(1, { energy: 1, mood: 1, tension: 5 }, [1]),
    ];
    const quiet = computeQuietTopics({ periodStarts: STARTS, entries });
    expect(quiet).not.toContain("energy_low");
    expect(quiet).not.toContain("mood_sensitivity");
    expect(quiet).not.toContain("intimacy");
  });

  it("needs 3 finished cycles with at least 5 entries each", () => {
    expect(
      computeQuietTopics({
        periodStarts: STARTS.slice(1),
        entries: entriesFor(5),
      }),
    ).toEqual([]);
    const four = entriesFor(5).filter((e) => e.date !== day(4));
    expect(computeQuietTopics({ periodStarts: STARTS, entries: four })).toEqual(
      [],
    );
  });

  it("measures intimacy only on entries with desire", () => {
    const withDesire = computeQuietTopics({
      periodStarts: STARTS,
      entries: entriesFor(5, { desire: 3 }),
    });
    expect(withDesire).toContain("intimacy");
    const without = computeQuietTopics({
      periodStarts: STARTS,
      entries: entriesFor(5),
    });
    expect(without).not.toContain("intimacy");
  });

  it("ignores gaps outside 21–45 days", () => {
    const starts = [0, 10, 38, 66, 94].map(day);
    expect(
      computeQuietTopics({ periodStarts: starts, entries: entriesFor(5) }),
    ).toEqual([]);
  });
});

describe("isThinned", () => {
  it("is deterministic and skips about two thirds of the days", () => {
    const dates = Array.from({ length: 90 }, (_, i) => day(i));
    const skipped = dates.filter((date) => isThinned(date, "cramps"));
    expect(dates.map((d) => isThinned(d, "cramps"))).toEqual(
      dates.map((d) => isThinned(d, "cramps")),
    );
    expect(skipped.length).toBeGreaterThan(30);
    expect(skipped.length).toBeLessThan(80);
  });
});

describe("personalInsight", () => {
  it("returns the patterns and the quiet topics of the same data", () => {
    const entries = entriesFor(5);
    const insight = personalInsight({ periodStarts: STARTS, entries });
    expect(insight.patterns).toEqual([]);
    expect(insight.quietTopics).toEqual(
      computeQuietTopics({ periodStarts: STARTS, entries }),
    );
  });
});
