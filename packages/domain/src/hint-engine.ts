import type { CheckinAnswers } from "./checkin.js";
import {
  type CalendarDate,
  fromDayNumber,
  toDayNumber,
} from "./cycle-forecast.js";
import type { CyclePhaseEstimate } from "./cycle-phase.js";
import {
  type DetailTopic,
  type HintTier,
  isInPool,
  isRuleAllowed,
} from "./hint-detail.js";
import {
  type DataPoint,
  type EngineRule,
  isDataRule,
  ruleMatches,
} from "./hint-rules.js";

export type HintCategory =
  "relief" | "tenderness" | "attention" | "space" | "appreciation";
export type GrammaticalForm = "feminine" | "masculine" | "neutral";

/** Structurally the same as the template of the content library. */
export interface HintTemplate {
  id: string;
  category: HintCategory;
  text: Record<GrammaticalForm, string>;
  tier?: HintTier;
  topic?: DetailTopic;
}

export type { EngineRule };

export const HINT_ENTRY_DAYS = 3;
export const HINT_HISTORY_DAYS = 14;
export const HINT_NO_REPEAT_DAYS = 7;
export const HINT_DAYS_AHEAD = 3;
const CHECKIN_WEEK_DAYS = 7;

export interface HintDay {
  date: CalendarDate;
  /** The phase estimate of this very day. */
  estimate: CyclePhaseEstimate;
}

export interface HintWellbeingEntry {
  date: CalendarDate;
  energy?: number;
  mood?: number;
  tags?: readonly string[];
  desire?: number;
}

export interface HintCheckin {
  date: CalendarDate;
  answers: CheckinAnswers;
}

export interface PastHint {
  date: CalendarDate;
  templateId: string;
}

export interface HintEngineInput {
  /** The current date, passed by the caller. */
  today: CalendarDate;
  /** The days to generate hints for, each with its own phase estimate. */
  days: readonly HintDay[];
  entries: readonly HintWellbeingEntry[];
  checkin?: HintCheckin;
  pastHints: readonly PastHint[];
  form: GrammaticalForm;
  rules: readonly EngineRule[];
  templates: readonly HintTemplate[];
  contentVersion: number;
  /** Missing means no detailed topic is allowed. */
  allowedTopics?: readonly DetailTopic[];
}

/** Contains nothing but these fields (FR-CYC-09). */
export interface GeneratedHint {
  templateId: string;
  contentVersion: number;
  category: HintCategory;
  date: CalendarDate;
  text: string;
  /** Always set by the engine; a missing one counts as basic. */
  tier?: HintTier;
  /** Stays on the phone: lets it withdraw the hints of a topic. */
  topic?: DetailTopic;
}

/** Code unit order, so the result does not depend on the device locale. */
function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Rules of a topic rotate by the day seed instead of by id, with no
 * frequency limit; the other rules keep the order by id.
 */
function byPriority(date: CalendarDate) {
  const key = (rule: EngineRule): number =>
    rule.topic === undefined ? 0 : hash(`${date}|${rule.id}`);
  return (a: EngineRule, b: EngineRule): number =>
    b.priority - a.priority || key(a) - key(b) || compareIds(a.id, b.id);
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

/** A small deterministic generator (mulberry32). */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j] as T, result[i] as T];
  }
  return result;
}

function collectPoints(input: HintEngineInput, today: number): DataPoint[] {
  const points: DataPoint[] = [];
  for (const entry of input.entries) {
    const age = today - toDayNumber(entry.date);
    if (age >= 0 && age < HINT_ENTRY_DAYS) {
      points.push({
        source: "entry",
        energy: entry.energy,
        mood: entry.mood,
        tags: entry.tags,
        desire: entry.desire,
      });
    }
  }
  if (input.checkin) {
    const age = today - toDayNumber(input.checkin.date);
    if (age >= 0 && age < CHECKIN_WEEK_DAYS) {
      points.push({
        source: "checkin",
        energy: input.checkin.answers.energy,
        mood: input.checkin.answers.mood,
      });
    }
  }
  return points;
}

export function generateHints(input: HintEngineInput): GeneratedHint[] {
  const today = toDayNumber(input.today);
  const points = collectPoints(input, today);

  const used: PastHint[] = input.pastHints.filter((hint) => {
    const age = today - toDayNumber(hint.date);
    return age >= 0 && age < HINT_HISTORY_DAYS;
  });

  const days = [
    ...new Map(input.days.map((day) => [toDayNumber(day.date), day])),
  ]
    .sort(([a], [b]) => a - b)
    .slice(0, HINT_DAYS_AHEAD);

  const result: GeneratedHint[] = [];
  for (const [dayNumber, day] of days) {
    const date = fromDayNumber(dayNumber);
    // Data rules go first whatever the priority (FR-CYC-08).
    const sorted = [...input.rules].sort(byPriority(date));
    const ordered = [
      ...sorted.filter(isDataRule),
      ...sorted.filter((rule) => !isDataRule(rule)),
    ];
    const blocked = new Set(
      used
        .filter(
          (hint) =>
            Math.abs(dayNumber - toDayNumber(hint.date)) < HINT_NO_REPEAT_DAYS,
        )
        .map((hint) => hint.templateId),
    );
    const hint = pickHint(input, ordered, { day, date, points, blocked });
    if (hint) {
      result.push(hint);
      used.push({ date, templateId: hint.templateId });
    }
  }
  return result;
}

interface DayContext {
  day: HintDay;
  date: CalendarDate;
  points: readonly DataPoint[];
  blocked: ReadonlySet<string>;
}

function pickHint(
  input: HintEngineInput,
  rules: readonly EngineRule[],
  context: DayContext,
): GeneratedHint | undefined {
  const { day, date, points, blocked } = context;
  for (const rule of rules) {
    if (!ruleMatches(rule, day.estimate.phase, points)) continue;
    const detail = {
      allowedTopics: input.allowedTopics ?? [],
      estimate: day.estimate,
      points,
    };
    if (!isRuleAllowed(rule, detail)) continue;
    const random = seeded(hash(`${date}|${rule.id}`));
    for (const category of shuffled(rule.categories, random)) {
      const candidates = input.templates
        .filter(
          (t) =>
            t.category === category && !blocked.has(t.id) && isInPool(t, rule),
        )
        .sort((a, b) => compareIds(a.id, b.id));
      if (candidates.length === 0) continue;
      const template = candidates[
        Math.floor(random() * candidates.length)
      ] as HintTemplate;
      return {
        templateId: template.id,
        contentVersion: input.contentVersion,
        category,
        date,
        text: template.text[input.form],
        tier: template.tier ?? "basic",
        ...(template.tier === "detailed" && { topic: template.topic }),
      };
    }
  }
  return undefined;
}
