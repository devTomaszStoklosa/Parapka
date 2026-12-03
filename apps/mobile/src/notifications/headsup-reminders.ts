import { PREMENSTRUAL_DAYS, type CalendarDate } from "@parapka/domain";

import { dateOf, momentOf } from "./chore-reminders";
import type { PlannedNotification } from "./planned";

/** The fixed hour of the heads-up; the settings have no field for it. */
export const HEADS_UP_TIME = "09:00";

export interface HeadsUpInput {
  /** The cycle panel is on and the forecast can be trusted. */
  readonly enabled: boolean;
  /** The forecast start of the next period, null without a forecast. */
  readonly nextStart: CalendarDate | null;
  readonly today: CalendarDate;
  readonly fromMs: number;
  readonly toMs: number;
}

/**
 * The heads-up before the premenstrual phase (FR-NOT-05), from local data
 * only: at most one per cycle, the day before the phase starts. Nothing when
 * it is off, without a forecast or when that day has passed. The text names
 * no cycle and no symptom.
 */
export function planHeadsUpReminders({
  enabled,
  nextStart,
  today,
  toMs,
}: HeadsUpInput): PlannedNotification[] {
  if (!enabled || nextStart === null) return [];
  const [year = 0, month = 1, day = 1] = nextStart.split("-").map(Number);
  const date = dateOf(new Date(year, month - 1, day - (PREMENSTRUAL_DAYS + 1)));
  const atMs = momentOf(date, HEADS_UP_TIME);
  if (date < today || atMs > toMs) return [];
  return [
    {
      id: `cycle-headsup:${nextStart}`,
      type: "cycle-headsup",
      atMs,
      title: { key: "notifications.cycleHeadsUp.title" },
      body: { key: "notifications.cycleHeadsUp.body" },
    },
  ];
}
