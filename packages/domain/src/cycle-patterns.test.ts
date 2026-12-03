import { describe, expect, it } from "vitest";

import { fromDayNumber, toDayNumber } from "./cycle-forecast.js";
import { computeCyclePatterns, type PatternEntry } from "./cycle-patterns.js";

const BASE = toDayNumber("2026-01-01");

/** Period starts `lengths` days apart, beginning on BASE (one extra start). */
function starts(lengths: readonly number[]): string[] {
  let day = BASE;
  const out = [fromDayNumber(day)];
  for (const length of lengths) {
    day += length;
    out.push(fromDayNumber(day));
  }
  return out;
}

/** An entry on cycle day `day` (from the start) of the cycle starting at `at`. */
function entry(
  at: string,
  day: number,
  patch: Partial<PatternEntry> = {},
): PatternEntry {
  return {
    date: fromDayNumber(toDayNumber(at) + day - 1),
    energy: 3,
    mood: 3,
    tension: 3,
    tags: [],
    ...patch,
  };
}

const tagged = (at: string, day: number, tag = "breast_tenderness") =>
  entry(at, day, { tags: [tag] });

function threeDays(at: string, from = 24, to = 26): PatternEntry[] {
  const out: PatternEntry[] = [];
  for (let d = from; d <= to; d++) out.push(tagged(at, d));
  return out;
}

/** Equal cycle lengths repeat each pattern on both axes; look at `start`. */
const onStart = (input: Parameters<typeof computeCyclePatterns>[0]) =>
  computeCyclePatterns(input).filter((p) => p.axis === "start");

describe("computeCyclePatterns", () => {
  it("needs three finished cycles", () => {
    const s = starts([28, 28, 28]);
    const two = [...threeDays(s[0] ?? ""), ...threeDays(s[1] ?? "")];
    expect(onStart({ periodStarts: s, entries: two })).toEqual([]);
    const three = [...two, ...threeDays(s[2] ?? "")];
    expect(onStart({ periodStarts: s, entries: three })).toEqual([
      {
        signal: "breast_tenderness",
        axis: "start",
        fromDay: 24,
        toDay: 26,
        cycles: 3,
        hits: 3,
      },
    ]);
  });

  it("needs half of the cycles with an entry in the window", () => {
    const s = starts([28, 28, 28, 28]);
    const quiet = (i: number) => entry(s[i] ?? "", 25);
    const entries = (hit: number[]) =>
      [0, 1, 2, 3].map((i) =>
        hit.includes(i) ? tagged(s[i] ?? "", 25) : quiet(i),
      );
    const two = onStart({
      periodStarts: s,
      entries: entries([0, 1]),
    });
    expect(two).toEqual([
      expect.objectContaining({ fromDay: 25, toDay: 25, cycles: 4, hits: 2 }),
    ]);
    expect(onStart({ periodStarts: s, entries: entries([0]) })).toEqual([]);
  });

  it("uses the window of one day on each side", () => {
    const s = starts([28, 28, 28]);
    const entries = [
      tagged(s[0] ?? "", 24),
      tagged(s[1] ?? "", 25),
      tagged(s[2] ?? "", 26),
    ];
    expect(onStart({ periodStarts: s, entries })).toEqual([
      expect.objectContaining({ fromDay: 25, toDay: 25, cycles: 3, hits: 3 }),
    ]);
  });

  it("leaves cycles without an entry in the window out of the count", () => {
    const s = starts([28, 28, 28, 28, 28]);
    const entries = [
      tagged(s[0] ?? "", 25),
      tagged(s[1] ?? "", 25),
      entry(s[2] ?? "", 25),
      entry(s[3] ?? "", 5),
      entry(s[4] ?? "", 5),
    ];
    expect(onStart({ periodStarts: s, entries })).toEqual([
      expect.objectContaining({ axis: "start", cycles: 3, hits: 2 }),
    ]);
  });

  it("finds a pattern counted from the end of cycles of other lengths", () => {
    const s = starts([28, 35, 24, 28]);
    const last = (at: string, length: number) =>
      [0, 1, 2].map((i) => tagged(at, length - i));
    const entries = [
      ...last(s[0] ?? "", 28),
      ...last(s[1] ?? "", 35),
      ...last(s[2] ?? "", 24),
    ];
    expect(computeCyclePatterns({ periodStarts: s, entries })).toEqual([
      {
        signal: "breast_tenderness",
        axis: "end",
        fromDay: 1,
        toDay: 3,
        cycles: 3,
        hits: 3,
      },
    ]);
  });

  it("derives signals from the scales and ignores a missing desire", () => {
    const s = starts([28, 28, 28]);
    const all = (patch: Partial<PatternEntry>) =>
      [0, 1, 2].map((i) => entry(s[i] ?? "", 10, patch));
    const signals = (patch: Partial<PatternEntry>) =>
      computeCyclePatterns({ periodStarts: s, entries: all(patch) })
        .filter((p) => p.axis === "start")
        .map((p) => p.signal);
    expect(signals({ energy: 2 })).toEqual(["energy_low"]);
    expect(signals({ mood: 1 })).toEqual(["mood_low"]);
    expect(signals({ tension: 4 })).toEqual(["tension_high"]);
    expect(signals({ desire: 4 })).toEqual(["desire_high"]);
    expect(signals({ desire: 2 })).toEqual(["desire_low"]);
    expect(signals({})).toEqual([]);
  });

  it("does not take a gap of 60 days for a cycle", () => {
    const s = starts([28, 60, 28]);
    const entries = [0, 1, 2].map((i) => tagged(s[i] ?? "", 25));
    expect(computeCyclePatterns({ periodStarts: s, entries })).toEqual([]);
  });

  it("is pure", () => {
    const s = starts([28, 28, 28]);
    const input = {
      periodStarts: s,
      entries: [0, 1, 2].map((i) => tagged(s[i] ?? "", 25)),
    };
    const copy = structuredClone(input);
    const first = computeCyclePatterns(input);
    expect(computeCyclePatterns(input)).toEqual(first);
    expect(input).toEqual(copy);
  });

  it("handles no entries, one period start and duplicate dates", () => {
    const s = starts([28, 28, 28]);
    expect(computeCyclePatterns({ periodStarts: s, entries: [] })).toEqual([]);
    const lone = [tagged(s[0] ?? "", 5)];
    expect(
      computeCyclePatterns({ periodStarts: [s[0] ?? ""], entries: lone }),
    ).toEqual([]);
    const entries = [0, 1, 2].flatMap((i) => [
      tagged(s[i] ?? "", 25),
      tagged(s[i] ?? "", 25),
      tagged(s[i] ?? "", 25, "acne"),
    ]);
    const bySignal = computeCyclePatterns({
      periodStarts: [...s, s[1] ?? ""],
      entries,
    })
      .filter((p) => p.axis === "start")
      .map((p) => [p.signal, p.hits]);
    expect(bySignal).toEqual([
      ["acne", 3],
      ["breast_tenderness", 3],
    ]);
  });

  it("ignores entries outside the finished cycles", () => {
    const s = starts([28, 28, 28]);
    const before = fromDayNumber(BASE - 3);
    const after = tagged(s[3] ?? "", 2);
    const entries = [
      ...[0, 1, 2].map((i) => tagged(s[i] ?? "", 25)),
      { ...tagged(s[0] ?? "", 1), date: before },
      after,
    ];
    expect(computeCyclePatterns({ periodStarts: s, entries })).toHaveLength(2);
  });
});
