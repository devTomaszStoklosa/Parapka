import { expect, it, vi } from "vitest";

import { defaultConsent } from "../consent/consent-model";
import { createConsentRepository } from "../consent/consent-repository";
import {
  createCycleSettingsRepository,
  UNKNOWN_CYCLE_SETTINGS,
} from "../data/cycle-settings";
import { changeChannel } from "../data/change-listeners";
import { createMemoryDatabase } from "../data/memory-database";
import type { Profile } from "../data/profile";
import { createProfileRepository } from "../data/profile-repository";
import { createDetailSettings } from "./detail-settings";

const PROFILE = { cycle: "yes", shareGoalsWithPartner: false } as Profile;

async function setup(options: { panel?: boolean } = {}) {
  const database = createMemoryDatabase();
  const profiles = createProfileRepository(database);
  await profiles.save(PROFILE);
  const consent = createConsentRepository({
    database,
    clock: { nowMs: () => 1_000 },
    profiles,
  });
  await consent.save({ ...defaultConsent(PROFILE), CYCLE_HINTS: true });
  if (options.panel ?? true) {
    await createCycleSettingsRepository(database).save(UNKNOWN_CYCLE_SETTINGS);
  }
  return {
    database,
    consent,
    detail: createDetailSettings({ database, consent }),
  };
}

it("has no topics by default and keeps the ones turned on", async () => {
  const { detail } = await setup();
  expect(await detail.topics()).toEqual([]);
  await detail.setTopic("cramps", true);
  await detail.setTopic("sleep", true);
  await detail.setTopic("cramps", false);
  expect(await detail.topics()).toEqual(["sleep"]);
});

it("rejects an unknown topic and writes nothing", async () => {
  const { detail, database } = await setup();
  const before = await database.get("cycle-settings", "me");
  await expect(detail.setTopic("nope" as "sleep", true)).rejects.toThrow(
    "Unknown topic",
  );
  expect(await database.get("cycle-settings", "me")).toEqual(before);
});

it("throws without the cycle panel and writes nothing", async () => {
  const { detail, database } = await setup({ panel: false });
  await expect(detail.setTopic("cramps", true)).rejects.toThrow("panel");
  await expect(detail.setHormonal(true)).rejects.toThrow("panel");
  expect(await database.get("cycle-settings", "me")).toBeNull();
  expect(await detail.topics()).toEqual([]);
  expect(await detail.hormonal()).toBe(false);
  expect(await detail.allowedTopics()).toEqual([]);
});

it("allows topics only with the consent, the panel and no hormonal flag", async () => {
  const { detail, consent } = await setup();
  await detail.setTopic("cramps", true);
  expect(await detail.allowedTopics()).toEqual([]);
  await consent.setCategory("CYCLE_DETAIL", true);
  expect(await detail.allowedTopics()).toEqual(["cramps"]);
  await detail.setHormonal(true);
  expect(await detail.hormonal()).toBe(true);
  expect(await detail.allowedTopics()).toEqual([]);
  await detail.setHormonal(false);
  expect(await detail.allowedTopics()).toEqual(["cramps"]);
  await consent.setCategory("CYCLE_HINTS", false);
  expect(await detail.allowedTopics()).toEqual([]);
});

it("tells the listener about topics, the flag and the consent, not about the same value", async () => {
  const { detail, consent, database } = await setup();
  const listener = vi.fn();
  const stop = detail.subscribe(listener);
  const cycle = vi.fn();
  changeChannel(database, "cycle").subscribe(cycle);
  await detail.setTopic("cramps", true);
  await detail.setHormonal(true);
  await consent.setCategory("CYCLE_DETAIL", true);
  expect(listener).toHaveBeenCalledTimes(3);
  expect(cycle).toHaveBeenCalledTimes(2);
  await detail.setTopic("cramps", true);
  await detail.setHormonal(true);
  await consent.setCategory("CHECKIN", true);
  expect(listener).toHaveBeenCalledTimes(3);
  stop();
  await detail.setTopic("sleep", true);
  expect(listener).toHaveBeenCalledTimes(3);
});
