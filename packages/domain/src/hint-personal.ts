import {
  type CalendarDate,
  MAX_CYCLE_LENGTH,
  MIN_CYCLE_LENGTH,
  toDayNumber,
} from "./cycle-forecast.js";
import {
  type CyclePattern,
  type CyclePatternsInput,
  type PatternEntry,
  computeCyclePatterns,
} from "./cycle-patterns.js";
import type { CyclePhaseEstimate } from "./cycle-phase.js";
import type { GrammaticalForm, HintTemplate } from "./hint-engine.js";
import {
  type DetailContext,
  type DetailTopic,
  isCalendarReliable,
  isIntimacySuppressed,
  isRuleAllowed,
} from "./hint-detail.js";
import {
  type EngineRule,
  hash,
  isDataRule,
  isPatternRule,
  seeded,
} from "./hint-rules.js";

export const QUIET_MIN_ENTRIES = 5;
/** Share of the matching days on which a quiet topic still shows up. */
export const QUIET_TOPIC_SHARE = 1 / 3;
const QUIET_CYCLES = 3;

/** The topic each pattern signal raises; other signals change nothing. */
export const SIGNAL_TOPICS: ReadonlyMap<string, DetailTopic> = new Map([
  ["breast_tenderness", "body_tenderness"],
  ["cramps", "cramps"],
  ["fatigue", "energy_low"],
  ["energy_low", "energy_low"],
  ["sleep", "sleep"],
  ["irritability", "mood_sensitivity"],
  ["mood_low", "mood_sensitivity"],
  ["tension_high", "mood_sensitivity"],
  ["desire_high", "intimacy"],
]);

/** What the engine takes from the person's history; it stays on the phone. */
export interface PersonalInsight {
  patterns: readonly CyclePattern[];
  quietTopics?: readonly DetailTopic[];
}

function covers(pattern: CyclePattern, estimate: CyclePhaseEstimate): boolean {
  if (pattern.axis === "start") {
    return (
      pattern.fromDay <= estimate.cycleDay && estimate.cycleDay <= pattern.toDay
    );
  }
  return (
    isCalendarReliable(estimate) &&
    pattern.fromDay <= estimate.daysToNext &&
    estimate.daysToNext <= pattern.toDay
  );
}

/** The topics whose pattern covers the day. */
export function patternTopicsOn(
  patterns: readonly CyclePattern[],
  estimate: CyclePhaseEstimate,
): DetailTopic[] {
  const topics = new Set<DetailTopic>();
  for (const pattern of patterns) {
    const topic = SIGNAL_TOPICS.get(pattern.signal);
    if (topic !== undefined && covers(pattern, estimate)) topics.add(topic);
  }
  return [...topics];
}

/** A confirmed low-desire pattern covers the day. */
export function desireLowOn(
  patterns: readonly CyclePattern[],
  estimate: CyclePhaseEstimate,
): boolean {
  return patterns.some(
    (pattern) => pattern.signal === "desire_low" && covers(pattern, estimate),
  );
}

function lastClosedCycles(
  periodStarts: readonly CalendarDate[],
): { start: number; next: number }[] {
  const days = [...new Set(periodStarts.map(toDayNumber))].sort(
    (a, b) => a - b,
  );
  const cycles: { start: number; next: number }[] = [];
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
  return cycles.slice(-QUIET_CYCLES);
}

function signalsOf(entry: PatternEntry): string[] {
  const signals = [...entry.tags];
  if (entry.energy <= 2) signals.push("energy_low");
  if (entry.mood <= 2) signals.push("mood_low");
  if (entry.tension >= 4) signals.push("tension_high");
  if (entry.desire !== undefined && entry.desire >= 4) {
    signals.push("desire_high");
  }
  return signals;
}

function isQuietIn(entries: readonly PatternEntry[], topic: DetailTopic) {
  // No entry or no desire is no symptom, so intimacy counts desire entries only.
  const measurable =
    topic === "intimacy"
      ? entries.filter((entry) => entry.desire !== undefined)
      : entries;
  return (
    measurable.length >= QUIET_MIN_ENTRIES &&
    !entries.some((entry) =>
      signalsOf(entry).some((signal) => SIGNAL_TOPICS.get(signal) === topic),
    )
  );
}

/** Topics the person recorded no sign of in each of the last 3 cycles. */
export function computeQuietTopics(input: CyclePatternsInput): DetailTopic[] {
  const cycles = lastClosedCycles(input.periodStarts);
  if (cycles.length < QUIET_CYCLES) return [];
  const perCycle = cycles.map((cycle) =>
    input.entries.filter((entry) => {
      const day = toDayNumber(entry.date);
      return day >= cycle.start && day < cycle.next;
    }),
  );
  return [...new Set(SIGNAL_TOPICS.values())].filter((topic) =>
    perCycle.every((entries) => isQuietIn(entries, topic)),
  );
}

/** A quiet topic shows on some days only: true when this day is skipped. */
export function isThinned(date: CalendarDate, topic: string): boolean {
  return seeded(hash(`${date}|${topic}|quiet`))() >= QUIET_TOPIC_SHARE;
}

export function personalInsight(
  input: CyclePatternsInput,
): Required<PersonalInsight> {
  return {
    patterns: computeCyclePatterns(input),
    quietTopics: computeQuietTopics(input),
  };
}

export interface RuleUseContext extends DetailContext {
  date: CalendarDate;
  personal?: PersonalInsight;
}

function patternRuleFires(rule: EngineRule, context: RuleUseContext): boolean {
  const { personal, estimate, points } = context;
  if (personal === undefined || rule.when.pattern !== true) return false;
  const topic = rule.topic as DetailTopic | undefined;
  if (topic === undefined || !context.allowedTopics.includes(topic)) {
    return false;
  }
  if (topic === "intimacy" && isIntimacySuppressed(points)) return false;
  return patternTopicsOn(personal.patterns, estimate).includes(topic);
}

function isThinnedOut(rule: EngineRule, context: RuleUseContext): boolean {
  const topic = rule.topic as DetailTopic | undefined;
  if (topic === undefined || isDataRule(rule)) return false;
  return (
    context.personal?.quietTopics?.includes(topic) === true &&
    isThinned(context.date, topic)
  );
}

/** Whether a rule may fire today: consents, suppression and the patterns. */
export function isRuleUsable(rule: EngineRule, context: RuleUseContext) {
  const { personal, estimate } = context;
  const lowDesire =
    rule.topic === "intimacy" &&
    personal !== undefined &&
    desireLowOn(personal.patterns, estimate);
  if (lowDesire) return false;
  if (isPatternRule(rule)) return patternRuleFires(rule, context);
  return isRuleAllowed(rule, context) && !isThinnedOut(rule, context);
}

/**
 * Picks the template and its text. A pattern rule prefers the templates with
 * `personalText` and then words the hint personally; the others use `text`.
 */
export function pickTemplateText(
  rule: EngineRule,
  candidates: readonly HintTemplate[],
  random: () => number,
  form: GrammaticalForm,
): { template: HintTemplate; text: string } {
  const personal = isPatternRule(rule)
    ? candidates.filter((t) => t.personalText !== undefined)
    : [];
  const pool = personal.length > 0 ? personal : candidates;
  const template = pool[Math.floor(random() * pool.length)] as HintTemplate;
  const texts = personal.length > 0 ? template.personalText : template.text;
  return { template, text: (texts as HintTemplate["text"])[form] };
}
