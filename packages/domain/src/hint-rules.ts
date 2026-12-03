import type { CyclePhase } from "./cycle-phase.js";
import type { HintCategory } from "./hint-engine.js";

/** Structurally the same as the rule of the content library. */
export interface EngineRule {
  id: string;
  when: Record<string, unknown>;
  categories: HintCategory[];
  priority: number;
  topic?: string;
}

export interface DataPoint {
  source: "entry" | "checkin";
  energy?: number;
  mood?: number;
  tags?: readonly string[];
  desire?: number;
}

export const DATA_KEYS = [
  "energyMax",
  "energyMin",
  "moodMax",
  "source",
  "tagIncluded",
  "desireMin",
];
const KNOWN_KEYS = new Set([...DATA_KEYS, "phase"]);

export function isDataRule(rule: { when: Record<string, unknown> }): boolean {
  return DATA_KEYS.some((key) => key in rule.when);
}

function inRange(
  limit: unknown,
  value: number | undefined,
  isOk: (value: number, limit: number) => boolean,
): boolean {
  if (typeof limit !== "number" || value === undefined) return false;
  return isOk(value, limit);
}

function pointMatches(
  when: Record<string, unknown>,
  point: DataPoint,
): boolean {
  if ("source" in when && when.source !== point.source) return false;
  if ("tagIncluded" in when) {
    const tag = when.tagIncluded;
    if (typeof tag !== "string" || !point.tags?.includes(tag)) return false;
  }
  const checks: [
    string,
    number | undefined,
    (v: number, l: number) => boolean,
  ][] = [
    ["energyMax", point.energy, (v, l) => v <= l],
    ["energyMin", point.energy, (v, l) => v >= l],
    ["moodMax", point.mood, (v, l) => v <= l],
    ["desireMin", point.desire, (v, l) => v >= l],
  ];
  return checks.every(
    ([key, value, isOk]) => !(key in when) || inRange(when[key], value, isOk),
  );
}

export function ruleMatches(
  rule: EngineRule,
  phase: CyclePhase,
  points: readonly DataPoint[],
): boolean {
  const { when } = rule;
  if (Object.keys(when).some((key) => !KNOWN_KEYS.has(key))) return false;
  if ("phase" in when && when.phase !== phase) return false;
  if (!isDataRule(rule)) return true;
  return points.some((point) => pointMatches(when, point));
}
