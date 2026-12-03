import {
  estimateCyclePhase,
  forecastCycle,
  type CalendarDate,
  type Clock,
  type CycleConfig,
  type CycleForecast,
  type CyclePhaseEstimate,
  type HintWellbeingEntry,
  type CyclePatternsInput,
} from "@parapka/domain";

import { toLocalDateTime } from "../checkin/local-time";
import type { CycleProfile, CycleRepository } from "./cycle-repository";
import {
  periodDays,
  validatePeriod,
  type PeriodLog,
} from "./period-validation";
import type { WellbeingRepository } from "./wellbeing-repository";
import {
  validateWellbeing,
  WellbeingValidationError,
  type WellbeingEntry,
} from "./wellbeing-validation";

export interface CycleService {
  profile(): Promise<CycleProfile>;
  setWellbeingReminder(enabled: boolean): Promise<void>;
  periods(): Promise<PeriodLog[]>;
  /** Adds the entry, or replaces the one with the same `id`; throws when invalid. */
  savePeriod(period: PeriodLog): Promise<void>;
  deletePeriod(id: string): Promise<void>;
  /** The local date of today. */
  today(): CalendarDate;
  /** The forecast of the next period, or null without any saved start. */
  forecast(today: CalendarDate): Promise<CycleForecast | null>;
  /** The estimated phase of a day, or null before the last saved start. */
  phaseOn(
    date: CalendarDate,
    today: CalendarDate,
  ): Promise<CyclePhaseEstimate | null>;
  subscribe(listener: () => void): () => void;
  /** Adds the entry, or replaces the one of its day; throws when invalid. */
  saveWellbeing(entry: WellbeingEntry): Promise<void>;
  deleteWellbeing(date: CalendarDate): Promise<void>;
  wellbeingOn(date: CalendarDate): Promise<WellbeingEntry | null>;
  /** Only energy, mood, tags and desire (no tension, no note) of the days from `from` to `to`, for the engine. */
  wellbeingForHints(
    from: CalendarDate,
    to: CalendarDate,
  ): Promise<HintWellbeingEntry[]>;
  /** The period starts and entries (no note) of about the last six cycles, for the patterns. */
  personalData(): Promise<CyclePatternsInput>;
  /** Informs about every saved or deleted wellbeing entry. */
  subscribeWellbeing(listener: () => void): () => void;
}

/** Closed cycles read for the patterns: entries start at the seventh start from the end. */
const PATTERN_CYCLES = 6;

const pad = (value: number, length = 2) => String(value).padStart(length, "0");

const configOf = (profile: CycleProfile): CycleConfig =>
  profile.unknown
    ? { unknown: true }
    : {
        cycleLength: profile.typicalCycleLength,
        periodLength: profile.typicalPeriodLength,
      };

type WellbeingMethods = Pick<
  CycleService,
  | "saveWellbeing"
  | "deleteWellbeing"
  | "wellbeingOn"
  | "wellbeingForHints"
  | "subscribeWellbeing"
>;

function wellbeingMethods(
  wellbeing: WellbeingRepository,
  today: () => CalendarDate,
): WellbeingMethods {
  return {
    saveWellbeing: async (entry) => {
      const valid = validateWellbeing(entry);
      if (valid.date > today()) {
        throw new WellbeingValidationError("wellbeing date is in the future");
      }
      await wellbeing.put(valid);
    },
    deleteWellbeing: (date) => wellbeing.delete(date),
    wellbeingOn: (date) => wellbeing.get(date),
    subscribeWellbeing: (listener) => wellbeing.subscribe(listener),
    wellbeingForHints: async (from, to) =>
      (await wellbeing.range(from, to)).map(
        ({ date, energy, mood, tags, desire }) => ({
          date,
          energy,
          mood,
          tags,
          desire,
        }),
      ),
  };
}

async function personalData(
  repository: CycleRepository,
  wellbeing: WellbeingRepository,
  today: CalendarDate,
): Promise<CyclePatternsInput> {
  const starts = (await repository.periods()).map((p) => p.startDate);
  const from = starts[Math.max(0, starts.length - PATTERN_CYCLES - 1)];
  if (from === undefined) return { periodStarts: [], entries: [] };
  const entries = await wellbeing.range(from, today);
  return {
    periodStarts: starts,
    entries: entries.map(({ date, energy, mood, tension, desire, tags }) => ({
      date,
      energy,
      mood,
      tension,
      desire,
      tags,
    })),
  };
}

/** The cycle data of the phone: validation and estimates on top of the repository. */
export function createCycleService(deps: {
  clock: Clock;
  repository: CycleRepository;
  wellbeing: WellbeingRepository;
}): CycleService {
  const { clock, repository, wellbeing } = deps;
  const load = () => Promise.all([repository.profile(), repository.periods()]);
  const today = () => {
    const { year, month, day } = toLocalDateTime(clock.nowMs());
    return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
  };
  return {
    profile: () => repository.profile(),
    setWellbeingReminder: (enabled) => repository.setWellbeingReminder(enabled),
    periods: () => repository.periods(),
    subscribe: (listener) => repository.subscribe(listener),
    deletePeriod: (id) => repository.deletePeriod(id),
    today,
    personalData: () => personalData(repository, wellbeing, today()),
    ...wellbeingMethods(wellbeing, today),
    savePeriod: async (period) => {
      const [profile, periods] = await load();
      validatePeriod(period, periods, today(), profile.typicalPeriodLength);
      await repository.putPeriod(period);
    },
    forecast: async (day) => {
      const [profile, periods] = await load();
      if (periods.length === 0) return null;
      return forecastCycle({
        periodStarts: periods.map((p) => p.startDate),
        today: day,
        config: configOf(profile),
      });
    },
    phaseOn: async (date, day) => {
      const [profile, periods] = await load();
      const last = periods[periods.length - 1];
      if (!last || date < last.startDate) return null;
      return estimateCyclePhase({
        date,
        periodStarts: periods.map((p) => p.startDate),
        today: day,
        config: configOf(profile),
        periodDays: periodDays(periods, profile.typicalPeriodLength),
      });
    },
  };
}
