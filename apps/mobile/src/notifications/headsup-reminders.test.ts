import { expect, it } from "vitest";

import { HEADS_UP_TIME, planHeadsUpReminders } from "./headsup-reminders";
import { NOTIFICATION_TYPES } from "./notification-types";
import type { NotificationSettings } from "./notification-settings";
import { planNotifications } from "./planned";
import { DEFAULT_QUIET_HOURS } from "./quiet-hours";

const at = (day: number, hour: number, minute = 0) =>
  new Date(2027, 3, day, hour, minute).getTime();

const base = {
  enabled: true,
  nextStart: "2027-04-10",
  today: "2027-04-01",
  fromMs: at(1, 0),
  toMs: at(30, 0),
};

const settings = (
  headsUp: boolean,
  quietHours = DEFAULT_QUIET_HOURS,
): NotificationSettings => ({
  enabled: {
    ...(Object.fromEntries(
      NOTIFICATION_TYPES.map((type) => [type.id, type.defaultEnabled]),
    ) as NotificationSettings["enabled"]),
    "cycle-headsup": headsUp,
  },
  discreet: true,
  quietHours,
  partnerHintTime: "08:00",
  wellbeingTime: "20:00",
});

const plan = (headsUp: boolean, quietHours = DEFAULT_QUIET_HOURS) =>
  planNotifications({
    sources: [planHeadsUpReminders(base)],
    settings: settings(headsUp, quietHours),
    fromMs: base.fromMs,
    toMs: base.toMs,
  });

it("plans one heads-up the day before the premenstrual phase", () => {
  expect(HEADS_UP_TIME).toBe("09:00");
  const items = planHeadsUpReminders(base);
  expect(items.map(({ id, atMs }) => [id, atMs])).toEqual([
    ["cycle-headsup:2027-04-10", at(4, 9)],
  ]);
});

it("keeps the day across a month border", () => {
  const items = planHeadsUpReminders({
    ...base,
    nextStart: "2027-04-03",
    today: "2027-03-01",
  });
  expect(items.map(({ atMs }) => atMs)).toEqual([
    new Date(2027, 2, 28, 9).getTime(),
  ]);
});

it("plans on the day itself", () => {
  expect(planHeadsUpReminders({ ...base, today: "2027-04-04" })).toHaveLength(
    1,
  );
});

it("plans nothing when it is off or without a forecast", () => {
  expect(planHeadsUpReminders({ ...base, enabled: false })).toEqual([]);
  expect(planHeadsUpReminders({ ...base, nextStart: null })).toEqual([]);
});

it("plans nothing after the day of the heads-up", () => {
  expect(planHeadsUpReminders({ ...base, today: "2027-04-06" })).toEqual([]);
});

it("plans nothing beyond the range", () => {
  expect(planHeadsUpReminders({ ...base, toMs: at(3, 0) })).toEqual([]);
});

it("moves it to the end of the quiet hours (FR-NOT-07)", () => {
  const items = plan(true, { from: "08:00", to: "11:00" });
  expect(items.map(({ atMs }) => atMs)).toEqual([at(4, 11)]);
});

it("leaves it out while the type is off", () => {
  expect(plan(false)).toEqual([]);
  expect(plan(true).map(({ id }) => id)).toEqual(["cycle-headsup:2027-04-10"]);
});
