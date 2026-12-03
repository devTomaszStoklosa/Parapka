import type { CyclePhaseEstimate } from "./cycle-phase.js";
import type { DataPoint, EngineRule } from "./hint-rules.js";
import { isDataRule } from "./hint-rules.js";

/** The same literals as `HINT_TIERS` of the content library. */
export type HintTier = "basic" | "detailed";
/** The same literals as `DETAIL_TOPICS` of the content library. */
export type DetailTopic =
  | "body_tenderness"
  | "cramps"
  | "energy_low"
  | "sleep"
  | "mood_sensitivity"
  | "intimacy";

/** Desire at or below this level, in the last days, mutes intimacy hints. */
export const INTIMACY_SUPPRESS_DESIRE = 2;

export interface DetailTemplate {
  id: string;
  tier?: HintTier;
  topic?: string;
}

/** A calendar-only detailed hint needs a forecast that can be trusted. */
export function isCalendarReliable(estimate: CyclePhaseEstimate): boolean {
  return (
    estimate.confidence === "normal" &&
    !estimate.isIrregular &&
    !estimate.overdue
  );
}

/** Any recent entry with low desire mutes every intimacy template. */
export function isIntimacySuppressed(points: readonly DataPoint[]): boolean {
  return points.some(
    (point) =>
      point.source === "entry" &&
      point.desire !== undefined &&
      point.desire <= INTIMACY_SUPPRESS_DESIRE,
  );
}

export interface DetailContext {
  allowedTopics: readonly DetailTopic[];
  estimate: CyclePhaseEstimate;
  points: readonly DataPoint[];
}

/** Whether a rule may fire at all; rules without a topic always may. */
export function isRuleAllowed(rule: EngineRule, context: DetailContext) {
  if (rule.topic === undefined) return true;
  if (!(context.allowedTopics as readonly string[]).includes(rule.topic)) {
    return false;
  }
  if (rule.topic === "intimacy" && isIntimacySuppressed(context.points)) {
    return false;
  }
  return isDataRule(rule) || isCalendarReliable(context.estimate);
}

/** Detailed templates only for a rule of the same topic, else basic ones. */
export function isInPool(template: DetailTemplate, rule: EngineRule): boolean {
  if (template.tier !== "detailed") return rule.topic === undefined;
  return rule.topic !== undefined && template.topic === rule.topic;
}
