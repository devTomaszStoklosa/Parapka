import type { SymptomExpectation } from "@parapka/content";
import type { CyclePhase, CyclePhaseEstimate } from "@parapka/domain";
import { expect, it } from "vitest";

import { buildUpcomingDays } from "./upcoming-days";

const estimate = (
  phase: CyclePhase,
  extra: Partial<CyclePhaseEstimate> = {},
): CyclePhaseEstimate => ({
  phase,
  isIrregular: false,
  confidence: "normal",
  overdue: false,
  cycleDay: 10,
  daysToNext: 10,
  isEstimate: true,
  ...extra,
});

const entry = (
  id: string,
  phase: SymptomExpectation["phase"],
  kind: SymptomExpectation["kind"],
  frequency?: SymptomExpectation["frequency"],
): SymptomExpectation => ({
  id,
  phase,
  kind,
  ...(frequency ? { frequency } : {}),
  text: { feminine: `${id} f`, masculine: `${id} m`, neutral: `${id} n` },
  review: "unreviewed",
});

const library = [
  entry("m-rare", "follicular", "may", "rare"),
  entry("m-often", "follicular", "may", "often"),
  entry("m-some", "follicular", "may", "some"),
  entry("h1", "follicular", "helps"),
  entry("l1", "luteal", "may", "often"),
  entry("d-any", "any", "doctor"),
  entry("d-luteal", "luteal", "doctor"),
  entry("d-other", "menstruation", "doctor"),
];

const days = (...phases: CyclePhase[]) => phases.map((p) => estimate(p));
const build = (
  estimates: Parameters<typeof buildUpcomingDays>[0]["estimates"],
  extra: { hormonal?: boolean; library?: typeof library | null } = {},
) =>
  buildUpcomingDays({
    estimates,
    hormonal: extra.hormonal ?? false,
    library: extra.library === undefined ? library : extra.library,
    form: "feminine",
  });

it("groups the days of the same phase and sorts the frequencies", () => {
  const model = build(days("follicular", "follicular", "follicular", "luteal"));
  if (model.status !== "list") throw new Error("list expected");
  expect(model.groups.map((g) => [g.first, g.last, g.phase])).toEqual([
    [0, 2, "follicular"],
    [3, 3, "luteal"],
  ]);
  expect(model.groups[0]?.may.map((e) => e.id)).toEqual([
    "m-often",
    "m-some",
    "m-rare",
  ]);
  expect(model.groups[0]?.may[0]?.text).toBe("m-often f");
  expect(model.groups[0]?.helps.map((e) => e.id)).toEqual(["h1"]);
  expect(model.groups[1]?.helps).toEqual([]);
});

it("ends with the doctor entries of the shown phases and of any phase", () => {
  const model = build(days("follicular", "luteal", "luteal", "luteal"));
  if (model.status !== "list") throw new Error("list expected");
  expect(model.doctor.map((e) => e.id)).toEqual(["d-any", "d-luteal"]);
});

it("does not guess when a day is not reliable", () => {
  for (const extra of [
    { confidence: "low" as const },
    { isIrregular: true },
    { overdue: true },
  ]) {
    const estimates = [
      ...days("follicular", "follicular", "follicular"),
      estimate("luteal", extra),
    ];
    expect(build(estimates)).toEqual({ status: "unreliable" });
  }
});

it("shows one line while the hormonal flag is on", () => {
  expect(
    build(days("follicular", "follicular", "follicular", "follicular"), {
      hormonal: true,
    }),
  ).toEqual({ status: "hormonal" });
});

it("hides the card without a saved period or a library", () => {
  const four = days("follicular", "follicular", "follicular", "follicular");
  expect(build([null, null, null, null])).toEqual({ status: "hidden" });
  expect(build(four, { library: null })).toEqual({ status: "hidden" });
});
