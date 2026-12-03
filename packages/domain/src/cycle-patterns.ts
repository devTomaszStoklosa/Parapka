import {
  MAX_CYCLE_LENGTH,
  MIN_CYCLE_LENGTH,
  MIN_CYCLES_FOR_HISTORY,
  toDayNumber,
  type CalendarDate,
} from "./cycle-forecast.js";

/** Share of the cycles with an entry in the window that must show the signal. */
const MIN_HIT_SHARE = 0.5;

export type PatternAxis = "start" | "end";

/** The part of a wellbeing entry the patterns need; tags are plain strings. */
export interface PatternEntry {
  readonly date: CalendarDate;
  readonly energy: number;
  readonly mood: number;
  readonly tension: number;
  readonly desire?: number;
  readonly tags: readonly string[];
}

export interface CyclePatternsInput {
  readonly periodStarts: readonly CalendarDate[];
  readonly entries: readonly PatternEntry[];
}

/** A run of cycle days where the person's signal repeats. */
export interface CyclePattern {
  readonly signal: string;
  readonly axis: PatternAxis;
  readonly fromDay: number;
  readonly toDay: number;
  readonly cycles: number;
  readonly hits: number;
}

interface ClosedCycle {
  readonly start: number;
  readonly next: number;
}

/** Cycle indexes seen on each cycle day of one axis. */
type DayCycles = Map<number, Set<number>>;

interface AxisIndex {
  readonly entries: DayCycles;
  readonly signals: Map<string, DayCycles>;
}

const AXES: readonly PatternAxis[] = ["start", "end"];

function closedCycles(periodStarts: readonly CalendarDate[]): ClosedCycle[] {
  const days = [...new Set(periodStarts.map(toDayNumber))].sort(
    (a, b) => a - b,
  );
  const cycles: ClosedCycle[] = [];
  days.forEach((start, i) => {
    const next = days[i + 1];
    if (
      next !== undefined &&
      next - start >= MIN_CYCLE_LENGTH &&
      next - start <= MAX_CYCLE_LENGTH
    ) {
      cycles.push({ start, next });
    }
  });
  return cycles;
}

function entrySignals(entry: PatternEntry): string[] {
  const signals = [...entry.tags];
  if (entry.energy <= 2) signals.push("energy_low");
  if (entry.mood <= 2) signals.push("mood_low");
  if (entry.tension >= 4) signals.push("tension_high");
  if (entry.desire !== undefined && entry.desire >= 4) {
    signals.push("desire_high");
  }
  if (entry.desire !== undefined && entry.desire <= 2) {
    signals.push("desire_low");
  }
  return signals;
}

function addTo(map: DayCycles, day: number, cycle: number): void {
  const set = map.get(day) ?? new Set<number>();
  set.add(cycle);
  map.set(day, set);
}

function buildIndex(
  cycles: readonly ClosedCycle[],
  entries: readonly PatternEntry[],
): Record<PatternAxis, AxisIndex> {
  const index: Record<PatternAxis, AxisIndex> = {
    start: { entries: new Map(), signals: new Map() },
    end: { entries: new Map(), signals: new Map() },
  };
  for (const entry of entries) {
    const day = toDayNumber(entry.date);
    const cycle = cycles.findIndex((c) => day >= c.start && day < c.next);
    const found = cycles[cycle];
    if (found === undefined) continue;
    const days = { start: day - found.start + 1, end: found.next - day };
    for (const axis of AXES) {
      addTo(index[axis].entries, days[axis], cycle);
      for (const signal of entrySignals(entry)) {
        const byDay: DayCycles =
          index[axis].signals.get(signal) ?? (new Map() as DayCycles);
        addTo(byDay, days[axis], cycle);
        index[axis].signals.set(signal, byDay);
      }
    }
  }
  return index;
}

function windowCycles(map: DayCycles, day: number): Set<number> {
  const found = new Set<number>();
  for (let d = day - 1; d <= day + 1; d++) {
    map.get(d)?.forEach((cycle) => found.add(cycle));
  }
  return found;
}

interface DayScore {
  readonly day: number;
  readonly cycles: number;
  readonly hits: number;
}

/** The days of one signal that satisfy the rule, with their window counts. */
function scoreDays(index: AxisIndex, byDay: DayCycles): DayScore[] {
  const scores: DayScore[] = [];
  for (const day of [...byDay.keys()].sort((a, b) => a - b)) {
    const cycles = windowCycles(index.entries, day).size;
    const hits = windowCycles(byDay, day).size;
    if (cycles >= MIN_CYCLES_FOR_HISTORY && hits >= cycles * MIN_HIT_SHARE) {
      scores.push({ day, cycles, hits });
    }
  }
  return scores;
}

function toRanges(
  signal: string,
  axis: PatternAxis,
  scores: readonly DayScore[],
): CyclePattern[] {
  const groups: DayScore[][] = [];
  for (const score of scores) {
    const last = groups[groups.length - 1];
    if (last?.[last.length - 1]?.day === score.day - 1) last.push(score);
    else groups.push([score]);
  }
  return groups.map((group) => ({
    signal,
    axis,
    fromDay: group[0]?.day ?? 0,
    toDay: group[group.length - 1]?.day ?? 0,
    cycles: Math.max(...group.map((s) => s.cycles)),
    hits: Math.max(...group.map((s) => s.hits)),
  }));
}

/**
 * The person's repeating signals, from the finished cycles (two period starts
 * 21–45 days apart). A day with no entry says nothing, so only cycles with an
 * entry in the ±1 day window count. Pure: no clock, no input changes.
 */
export function computeCyclePatterns(
  input: CyclePatternsInput,
): CyclePattern[] {
  const cycles = closedCycles(input.periodStarts);
  const index = buildIndex(cycles, input.entries);
  const patterns: CyclePattern[] = [];
  for (const axis of AXES) {
    for (const [signal, byDay] of index[axis].signals) {
      patterns.push(...toRanges(signal, axis, scoreDays(index[axis], byDay)));
    }
  }
  return patterns.sort(
    (a, b) =>
      a.signal.localeCompare(b.signal) ||
      AXES.indexOf(a.axis) - AXES.indexOf(b.axis) ||
      a.fromDay - b.fromDay,
  );
}
