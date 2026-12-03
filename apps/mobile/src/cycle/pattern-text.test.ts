import type { CyclePattern } from "@parapka/domain";
import { expect, it } from "vitest";

import { patternSentences, signalLabel } from "./pattern-text";

const pattern = (
  signal: string,
  axis: "start" | "end",
  fromDay: number,
  toDay: number,
): CyclePattern => ({ signal, axis, fromDay, toDay, cycles: 4, hits: 3 });

it("joins the patterns of one range into one sentence", () => {
  expect(
    patternSentences([
      pattern("breast_tenderness", "start", 24, 27),
      pattern("energy_low", "start", 24, 27),
    ]),
  ).toEqual([
    "W dniach 24–27 cyklu najczęściej zapisujesz: tkliwe piersi, niższą energię",
  ]);
});

it("names a single day of the cycle", () => {
  expect(patternSentences([pattern("cramps", "start", 2, 2)])).toEqual([
    "W 2. dniu cyklu najczęściej zapisujesz: skurcze",
  ]);
});

it("counts the days before the period on the end axis", () => {
  expect(patternSentences([pattern("mood_low", "end", 1, 3)])).toEqual([
    "Na 1–3 dni przed miesiączką najczęściej zapisujesz: niższy nastrój",
  ]);
  expect(patternSentences([pattern("fatigue", "end", 2, 2)])).toEqual([
    "Na 2 dni przed miesiączką najczęściej zapisujesz: zmęczenie",
  ]);
  expect(patternSentences([pattern("fatigue", "end", 1, 1)])).toEqual([
    "Na 1 dzień przed miesiączką najczęściej zapisujesz: zmęczenie",
  ]);
});

it("keeps ranges and axes apart and labels every signal", () => {
  expect(
    patternSentences([
      pattern("cramps", "start", 1, 2),
      pattern("cramps", "end", 1, 2),
    ]),
  ).toHaveLength(2);
  expect(patternSentences([])).toEqual([]);
  expect(
    ["tension_high", "desire_high", "desire_low", "unknown"].map(signalLabel),
  ).toEqual([
    "większe napięcie",
    "większą ochotę",
    "mniejszą ochotę",
    "unknown",
  ]);
});
