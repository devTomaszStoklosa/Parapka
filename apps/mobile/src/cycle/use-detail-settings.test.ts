// @vitest-environment jsdom
import { DETAIL_TOPICS } from "@parapka/content";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

import { defaultConsent } from "../consent/consent-model";
import { wireConsent } from "../consent/wiring";
import {
  createCycleSettingsRepository,
  UNKNOWN_CYCLE_SETTINGS,
} from "../data/cycle-settings";
import { createMemoryDatabase } from "../data/memory-database";
import type { Profile } from "../data/profile";
import { createProfileRepository } from "../data/profile-repository";
import type { Platform } from "../platform/context";
import { createMemoryKeyStore } from "../platform/memory-key-store";
import { webSha256 } from "../platform/sha256";
import { createWebSodium } from "../platform/web-sodium";
import { loadContent } from "./content";
import { useDetailSettings } from "./use-detail-settings";
import { wireCycleHints } from "./wiring";

let sodium: Platform["sodium"];

beforeAll(async () => {
  sodium = await createWebSodium();
});

afterEach(cleanup);

const profile = (cycle: "yes" | "no"): Profile =>
  ({
    name: "Ala",
    form: "feminine",
    cycle,
    shareGoalsWithPartner: false,
  }) as Profile;

async function setup(
  options: { consent?: boolean; hints?: boolean; panel?: boolean } = {},
) {
  const platform: Platform = {
    sodium,
    keyStore: createMemoryKeyStore(),
    clock: { nowMs: () => 5_000 },
    database: createMemoryDatabase(),
    sha256: webSha256,
    relayUrl: "unused",
    appUrl: "unused",
  };
  await createProfileRepository(platform.database).save(profile("yes"));
  const { consent } = wireConsent(platform);
  if (options.consent ?? true) {
    await consent.save({
      ...defaultConsent(profile("yes")),
      CYCLE_HINTS: options.hints ?? true,
    });
  }
  if (options.panel ?? true) {
    await createCycleSettingsRepository(platform.database).save(
      UNKNOWN_CYCLE_SETTINGS,
    );
  }
  return { platform, consent, detail: wireCycleHints(platform).detail };
}

async function show(platform: Platform, load?: typeof loadContent) {
  const view = renderHook(() => useDetailSettings(platform, load));
  await waitFor(() => {
    expect(view.result.current.state.status).not.toBe("loading");
  });
  return view;
}

it("is loading before it has read anything", async () => {
  const { platform } = await setup();
  const view = renderHook(() => useDetailSettings(platform));
  expect(view.result.current.state).toEqual({ status: "loading" });
  await waitFor(() => {
    expect(view.result.current.state.status).toBe("ready");
  });
});

it("only explains without a consent, without hints or without the panel", async () => {
  for (const options of [
    { consent: false },
    { hints: false },
    { panel: false },
  ]) {
    const { platform } = await setup(options);
    const { result } = await show(platform);
    expect(result.current.state).toEqual({ status: "explain-only" });
    cleanup();
  }
});

it("turns the consent on and off without turning any topic on", async () => {
  const { platform, consent, detail } = await setup();
  const { result } = await show(platform);
  await act(() => result.current.setConsent(true));
  expect(await consent.isShared("CYCLE_DETAIL")).toBe(true);
  expect((await consent.current())?.savedAtMs).toBe(5_000);
  expect((await consent.current())?.textVersion).toBe(3);
  expect(await detail.topics()).toEqual([]);
  await waitFor(() => {
    expect(result.current.state).toMatchObject({
      status: "ready",
      consent: true,
      topics: [],
    });
  });
  await act(() => result.current.setConsent(false));
  expect(await consent.isShared("CYCLE_DETAIL")).toBe(false);
  await waitFor(() => {
    expect(result.current.state).toMatchObject({ consent: false });
  });
});

it("shows the first two texts of every topic in the form of the person", async () => {
  const { platform } = await setup();
  const { result } = await show(platform);
  const library = loadContent();
  const state = result.current.state;
  if (state.status !== "ready" || !library) throw new Error("not ready");
  for (const topic of DETAIL_TOPICS) {
    const expected = library.detailedTemplates.entries
      .filter((entry) => entry.topic === topic)
      .sort((a, b) => (a.id < b.id ? -1 : 1))
      .slice(0, 2)
      .map((entry) => entry.text.feminine);
    expect(expected).toHaveLength(2);
    expect(state.examples[topic]).toEqual(expected);
  }
});

it("turns a topic on and off", async () => {
  const { platform, detail } = await setup();
  const { result } = await show(platform);
  await act(() => result.current.setTopic("sleep", true));
  expect(await detail.topics()).toEqual(["sleep"]);
  await waitFor(() => {
    expect(result.current.state).toMatchObject({ topics: ["sleep"] });
  });
  await act(() => result.current.setTopic("sleep", false));
  expect(await detail.topics()).toEqual([]);
  await waitFor(() => {
    expect(result.current.state).toMatchObject({ topics: [] });
  });
});

it("reports a failed save and keeps the state", async () => {
  const { platform, detail } = await setup();
  const { result } = await show(platform);
  const before = result.current.state;
  const failing = vi
    .spyOn(detail, "setTopic")
    .mockRejectedValueOnce(new Error("disk"));
  await act(() => result.current.setTopic("cramps", true));
  expect(failing).toHaveBeenCalled();
  expect(result.current.state).toEqual({
    ...before,
    error: "Nie udało się. Spróbuj jeszcze raz.",
  });
  await act(() => result.current.setTopic("cramps", true));
  expect(result.current.state).toMatchObject({ error: null });
});

it("pauses the topics while the hormonal flag is on", async () => {
  const { platform, consent, detail } = await setup();
  await consent.setCategory("CYCLE_DETAIL", true);
  await detail.setTopic("cramps", true);
  const { result } = await show(platform);
  expect(await detail.allowedTopics()).toEqual(["cramps"]);
  await act(() => result.current.setHormonal(true));
  expect(await detail.allowedTopics()).toEqual([]);
  await waitFor(() => {
    expect(result.current.state).toMatchObject({
      hormonal: true,
      paused: true,
      topics: ["cramps"],
    });
  });
  await act(() => result.current.setHormonal(false));
  expect(await detail.allowedTopics()).toEqual(["cramps"]);
  await waitFor(() => {
    expect(result.current.state).toMatchObject({ paused: false });
  });
});

it("is unavailable without a valid library and does not turn topics on", async () => {
  const { platform, detail } = await setup();
  const { result } = await show(platform, () => null);
  expect(result.current.state).toEqual({ status: "unavailable" });
  await act(() => result.current.setTopic("sleep", true));
  expect(await detail.topics()).toEqual([]);
});

it("stops listening after it is removed", async () => {
  const { platform } = await setup();
  const view = await show(platform);
  view.unmount();
  await createProfileRepository(platform.database).save(profile("no"));
  expect(view.result.current.state.status).toBe("ready");
});
