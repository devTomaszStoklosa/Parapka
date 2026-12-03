import type {
  ExpectationKind,
  Frequency,
  SymptomExpectation,
} from "@parapka/content";
import {
  isCalendarReliable,
  type CyclePhase,
  type CyclePhaseEstimate,
  type GrammaticalForm,
} from "@parapka/domain";

/** The days of the card: today and the three after it. */
export const UPCOMING_DAYS = 4;

export interface UpcomingEntry {
  readonly id: string;
  readonly text: string;
  readonly frequency?: Frequency;
}

/** Neighbouring days of the same phase; `first` and `last` are offsets from today. */
export interface UpcomingGroup {
  readonly first: number;
  readonly last: number;
  readonly phase: CyclePhase;
  readonly may: readonly UpcomingEntry[];
  readonly helps: readonly UpcomingEntry[];
}

/**
 * The card: the lists, one neutral line (an unreliable calendar or the
 * hormonal flag), or nothing (no saved period, no library).
 */
export type UpcomingDays =
  | {
      readonly status: "list";
      readonly groups: readonly UpcomingGroup[];
      readonly doctor: readonly UpcomingEntry[];
    }
  | { readonly status: "unreliable" }
  | { readonly status: "hormonal" }
  | { readonly status: "hidden" };

export interface UpcomingInput {
  /** The phase estimates of today and the following days; null before the last saved start. */
  readonly estimates: readonly (CyclePhaseEstimate | null)[];
  readonly hormonal: boolean;
  /** The entries of the expectations library; null when it is unavailable. */
  readonly library: readonly SymptomExpectation[] | null;
  readonly form: GrammaticalForm;
}

const FREQUENCY_ORDER: Record<Frequency, number> = {
  often: 0,
  some: 1,
  rare: 2,
};

function entriesOf(
  library: readonly SymptomExpectation[],
  kind: ExpectationKind,
  phase: CyclePhase | null,
  form: GrammaticalForm,
): UpcomingEntry[] {
  return library
    .filter(
      (entry) =>
        entry.kind === kind && (phase === null || entry.phase === phase),
    )
    .map((entry) => ({
      id: entry.id,
      text: entry.text[form],
      ...(entry.frequency ? { frequency: entry.frequency } : {}),
    }))
    .sort(
      (a, b) =>
        FREQUENCY_ORDER[a.frequency ?? "rare"] -
        FREQUENCY_ORDER[b.frequency ?? "rare"],
    );
}

/** Puts the days of the same phase next to each other in one group. */
function phasesOf(estimates: readonly CyclePhaseEstimate[]) {
  const runs: { first: number; last: number; phase: CyclePhase }[] = [];
  for (const [offset, estimate] of estimates.entries()) {
    const run = runs[runs.length - 1];
    if (run?.phase === estimate.phase) run.last = offset;
    else runs.push({ first: offset, last: offset, phase: estimate.phase });
  }
  return runs;
}

/** Builds the card of the next days (FR-CYC-20); reads nothing, writes nothing. */
export function buildUpcomingDays(input: UpcomingInput): UpcomingDays {
  const { estimates, hormonal, library, form } = input;
  const known = estimates.filter((estimate) => estimate !== null);
  if (!library || known.length < estimates.length) return { status: "hidden" };
  if (hormonal) return { status: "hormonal" };
  if (!known.every(isCalendarReliable)) return { status: "unreliable" };
  const runs = phasesOf(known);
  const shown = new Set(runs.map((run) => run.phase));
  const doctor = library
    .filter(
      (entry) =>
        entry.kind === "doctor" &&
        (entry.phase === "any" || shown.has(entry.phase)),
    )
    .map((entry) => ({ id: entry.id, text: entry.text[form] }));
  return {
    status: "list",
    groups: runs.map((run) => ({
      ...run,
      may: entriesOf(library, "may", run.phase, form),
      helps: entriesOf(library, "helps", run.phase, form),
    })),
    doctor,
  };
}
