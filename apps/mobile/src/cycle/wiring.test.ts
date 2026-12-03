import { expect, it, vi } from "vitest";

import { createCycleSettingsRepository } from "../data/cycle-settings";
import { profile, setup } from "../sync/wiring-test-support";
import { HINTS } from "./hint-repository";
import { wireCycle, wireCycleHints } from "./wiring";

it("shares one cycle facade per platform", async () => {
  const { platform } = await setup();
  const other = await setup();
  expect(wireCycle(platform)).toBe(wireCycle(platform));
  expect(wireCycle(platform)).not.toBe(wireCycle(other.platform));
});

it("keeps the wellbeing entries in the facade of the platform", async () => {
  const { platform } = await setup();
  const cycle = wireCycle(platform);
  await cycle.saveWellbeing({
    date: cycle.today(),
    energy: 3,
    mood: 3,
    tension: 3,
    tags: [],
  });
  expect(await wireCycle(platform).wellbeingOn(cycle.today())).not.toBeNull();
});

it("makes the hints of the cycle data after the start and a change", async () => {
  const { platform, profiles } = await setup();
  const clock = { nowMs: () => new Date(2026, 10, 8, 12).getTime() };
  const own = { ...platform, clock };
  await profiles.save({ ...profile, cycle: "yes" });
  const { hints } = wireCycleHints(own);
  const first = new Promise<void>((resolve) => {
    const stop = hints.subscribe(() => {
      stop();
      resolve();
    });
  });
  await wireCycle(own).savePeriod({
    id: "p1",
    startDate: "2026-11-01",
    endDate: null,
  });
  await first;
  await wireCycleHints(own).generator.refresh();
  expect(await hints.range("2026-11-08", "2026-11-10")).toHaveLength(3);
});

it("gives the reactions of the platform, kept in the local database", async () => {
  const { platform } = await setup();
  const { reactions } = wireCycleHints(platform);
  await reactions.set("h1", "done");
  expect(wireCycleHints(platform).reactions).toBe(reactions);
  expect(await platform.database.get("hint-reactions", "h1")).toEqual({
    reaction: "done",
  });
});

it("shares one detail settings instance per platform", async () => {
  const { platform } = await setup();
  const other = await setup();
  expect(wireCycleHints(platform).detail).toBe(wireCycleHints(platform).detail);
  expect(wireCycleHints(platform).detail).not.toBe(
    wireCycleHints(other.platform).detail,
  );
});

it("makes the hints again after a change of the detail settings", async () => {
  const { platform, profiles } = await setup();
  const clock = { nowMs: () => new Date(2026, 10, 8, 12).getTime() };
  const own = { ...platform, clock };
  await profiles.save({ ...profile, cycle: "yes" });
  await createCycleSettingsRepository(own.database).save({
    unknown: false,
    lastPeriodStart: "2026-11-01",
    cycleLength: 28,
    periodLength: 5,
  });
  const { hints, generator, detail } = wireCycleHints(own);
  await generator.refresh();
  for (const record of await own.database.list(HINTS)) {
    await own.database.delete(HINTS, record.id);
  }
  await detail.setHormonal(true);
  await vi.waitFor(async () => {
    expect(await hints.range("2026-11-09", "2026-11-10")).toHaveLength(2);
  });
});
