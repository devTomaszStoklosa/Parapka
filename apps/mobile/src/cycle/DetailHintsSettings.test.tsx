// @vitest-environment jsdom
import { DETAIL_TOPICS, type DetailTopic } from "@parapka/content";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeAll, expect, it } from "vitest";

import { defaultConsent } from "../consent/consent-model";
import { wireConsent } from "../consent/wiring";
import {
  createCycleSettingsRepository,
  UNKNOWN_CYCLE_SETTINGS,
} from "../data/cycle-settings";
import type { JsonValue } from "../data/local-database";
import { createMemoryDatabase } from "../data/memory-database";
import type { Profile } from "../data/profile";
import { createProfileRepository } from "../data/profile-repository";
import { pl } from "../i18n/pl";
import { PlatformProvider, type Platform } from "../platform/context";
import { createMemoryKeyStore } from "../platform/memory-key-store";
import { webSha256 } from "../platform/sha256";
import { createWebSodium } from "../platform/web-sodium";
import { loadContent } from "./content";
import { DetailHintsSettings } from "./DetailHintsSettings";
import { wireCycleHints } from "./wiring";

const d = pl.cycleDetail;
const form = "feminine";

let sodium: Platform["sodium"];
beforeAll(async () => {
  sodium = await createWebSodium();
});
afterEach(cleanup);

const noLibrary = () => null;

async function show(
  options: {
    paired?: boolean;
    hints?: boolean;
    load?: typeof loadContent;
  } = {},
) {
  const memory = createMemoryDatabase();
  const control = { fail: false };
  const database = {
    ...memory,
    put: (collection: string, id: string, value: JsonValue) =>
      control.fail
        ? Promise.reject(new Error("disk"))
        : memory.put(collection, id, value),
  };
  const platform: Platform = {
    sodium,
    keyStore: createMemoryKeyStore(),
    clock: { nowMs: () => 5_000 },
    database,
    sha256: webSha256,
    relayUrl: "unused",
    appUrl: "unused",
  };
  const profile = { name: "Ala", form, cycle: "yes" } as Profile;
  await createProfileRepository(memory).save(profile);
  const { consent } = wireConsent(platform);
  if (options.paired ?? true) {
    await consent.save({
      ...defaultConsent(profile),
      CYCLE_HINTS: options.hints ?? true,
    });
    await createCycleSettingsRepository(memory).save(UNKNOWN_CYCLE_SETTINGS);
  }
  const { detail } = wireCycleHints(platform);
  render(
    <PlatformProvider platform={platform}>
      <DetailHintsSettings load={options.load} />
    </PlatformProvider>,
  );
  return { consent, detail, control };
}

const mainSwitch = () => screen.findByRole("switch", { name: d.consent });
const topicSwitch = (topic: DetailTopic) =>
  screen.getByRole("switch", {
    name: d.topics[topic.replace(/_/g, "-") as keyof typeof d.topics],
  });
const isOn = (node: HTMLElement) => (node as HTMLInputElement).checked;

it("only explains before the pairing, without switches", async () => {
  await show({ paired: false });
  expect(await screen.findByText(d.beforePairing)).toBeTruthy();
  expect(screen.getByRole("heading", { name: d.title })).toBeTruthy();
  expect(screen.queryAllByRole("switch")).toEqual([]);
});

it("only explains while the cycle hints are off, without switches", async () => {
  await show({ hints: false });
  expect(await screen.findByText(d.beforePairing)).toBeTruthy();
  expect(screen.queryAllByRole("switch")).toEqual([]);
});

it("says the honest things before the main switch is on", async () => {
  await show();
  await mainSwitch();
  expect(screen.getByText(d.informational)).toBeTruthy();
  expect(screen.getByText(d.deletion)).toBeTruthy();
  expect(screen.getByText(d.tier)).toBeTruthy();
  expect(screen.queryByRole("switch", { name: d.topics.sleep })).toBeNull();
});

it("saves the consent, then shows the topics with the two texts, all off", async () => {
  const { consent, detail } = await show();
  fireEvent.click(await mainSwitch());
  await screen.findByRole("switch", { name: d.topics.sleep });
  expect(await consent.isShared("CYCLE_DETAIL")).toBe(true);
  const record = await consent.current();
  expect(record?.savedAtMs).toBe(5_000);
  expect(record?.textVersion).toBe(3);
  expect(await detail.topics()).toEqual([]);
  const library = loadContent();
  const entries = library?.detailedTemplates.entries ?? [];
  for (const topic of DETAIL_TOPICS) {
    expect(isOn(topicSwitch(topic))).toBe(false);
    const texts = entries
      .filter((entry) => entry.topic === topic)
      .sort((a, b) => (a.id < b.id ? -1 : 1))
      .slice(0, 2)
      .map((entry) => entry.text[form]);
    expect(texts).toHaveLength(2);
    for (const text of texts) expect(screen.getByText(text)).toBeTruthy();
  }
});

it("turns a topic on and off", async () => {
  const { detail } = await show();
  fireEvent.click(await mainSwitch());
  await screen.findByRole("switch", { name: d.topics.sleep });
  fireEvent.click(topicSwitch("sleep"));
  await waitFor(async () => {
    expect(await detail.topics()).toEqual(["sleep"]);
  });
  await waitFor(() => {
    expect(isOn(topicSwitch("sleep"))).toBe(true);
  });
  fireEvent.click(topicSwitch("sleep"));
  await waitFor(async () => {
    expect(await detail.topics()).toEqual([]);
  });
});

it("shows the failure and keeps the state when a save fails", async () => {
  const { detail, control } = await show();
  fireEvent.click(await mainSwitch());
  await screen.findByRole("switch", { name: d.topics.sleep });
  control.fail = true;
  fireEvent.click(topicSwitch("sleep"));
  expect(await screen.findByText(d.failed)).toBeTruthy();
  expect(await detail.topics()).toEqual([]);
  expect(isOn(topicSwitch("sleep"))).toBe(false);
});

it("adds the note to intimacy, whose texts carry a note without pressure", async () => {
  await show();
  fireEvent.click(await mainSwitch());
  await screen.findByRole("switch", { name: d.topics.intimacy });
  expect(screen.getByText(d.intimacyNote)).toBeTruthy();
  const notes = ["bez oczekiwań", "bez presji", "„nie” jest w porządku"];
  const entries = loadContent()?.detailedTemplates.entries ?? [];
  const texts = entries
    .filter((entry) => entry.topic === "intimacy")
    .sort((a, b) => (a.id < b.id ? -1 : 1))
    .slice(0, 2)
    .map((entry) => entry.text[form]);
  for (const text of texts) {
    expect(notes.some((note) => text.includes(note))).toBe(true);
    expect(screen.getByText(text)).toBeTruthy();
  }
});

it("pauses the topics while the hormonal switch is on", async () => {
  const { detail } = await show();
  fireEvent.click(await mainSwitch());
  await screen.findByRole("switch", { name: d.topics.sleep });
  fireEvent.click(topicSwitch("sleep"));
  await waitFor(async () => {
    expect(await detail.topics()).toEqual(["sleep"]);
  });
  fireEvent.click(screen.getByRole("switch", { name: d.hormonal.label }));
  expect(await screen.findByText(d.paused)).toBeTruthy();
  expect(await detail.allowedTopics()).toEqual([]);
  expect(screen.queryByRole("switch", { name: d.topics.sleep })).toBeNull();
  expect(await detail.topics()).toEqual(["sleep"]);
  fireEvent.click(screen.getByRole("switch", { name: d.hormonal.label }));
  await waitFor(() => {
    expect(screen.queryByText(d.paused)).toBeNull();
  });
  expect(await detail.allowedTopics()).toEqual(["sleep"]);
});

it("keeps the focus order: main switch, topics, hormonal switch", async () => {
  await show();
  fireEvent.click(await mainSwitch());
  await screen.findByRole("switch", { name: d.topics.sleep });
  const names = screen
    .getAllByRole("switch")
    .map((node) => node.getAttribute("aria-label") ?? node.textContent);
  expect(names[0]).toBe(d.consent);
  expect(names.at(-1)).toBe(d.hormonal.label);
  expect(names).toHaveLength(DETAIL_TOPICS.length + 2);
});

it("shows an error and no examples when the library is unavailable", async () => {
  await show({ load: noLibrary });
  expect(await screen.findByText(d.unavailable)).toBeTruthy();
  expect(screen.queryAllByRole("switch")).toEqual([]);
  expect(screen.queryByText(d.examples)).toBeNull();
});
