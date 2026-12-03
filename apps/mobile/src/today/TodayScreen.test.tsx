// @vitest-environment jsdom
import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import {
  setupCheckin,
  showToday,
  useSodium,
} from "../checkin/checkin-test-screen-support";
import { defaultConsent } from "../consent/consent-model";
import { wireConsent } from "../consent/wiring";
import { wireCycle, wireCycleHints } from "../cycle/wiring";
import { createCycleSettingsRepository } from "../data/cycle-settings";
import { createProfileRepository } from "../data/profile-repository";
import { press } from "../chores/planner-test-support";
import { profile } from "../sync/wiring-test-support";
import { wireChores } from "../sync/wiring";
import { pl } from "../i18n/pl";
import { render } from "@testing-library/react";
import { vi } from "vitest";
import { PlatformProvider, type Platform } from "../platform/context";
import { TodayScreen } from "./TodayScreen";

useSodium();
afterEach(cleanup);

it("shows the title and the check-in card", async () => {
  const { platform } = await setupCheckin(true);
  showToday(platform);
  expect(screen.getByRole("heading").textContent).toBe(pl.screens.today.title);
  expect(await screen.findByText(pl.checkin.form.save)).toBeTruthy();
});

it("shows the hint of the partner above the check-in card", async () => {
  const { platform } = await setupCheckin(true);
  const field = (value: string) => ({ value, hlc: "000000000000001-00000-a" });
  await wireCycleHints(platform).received.merge({
    entity: "Hint",
    id: "h1",
    op: "upsert",
    fields: {
      forDate: field("2026-11-11"),
      text: field("Tekst h1"),
      category: field("space"),
      status: field("scheduled"),
    },
  });
  showToday(platform);
  await waitFor(() => {
    const text = document.body.textContent;
    expect(text).toContain("Tekst h1");
    expect(text.indexOf("Tekst h1")).toBeLessThan(
      text.indexOf(pl.checkin.form.save),
    );
  });
});

it("has no card of the partner without a received hint", async () => {
  const { platform } = await setupCheckin(true);
  showToday(platform);
  await screen.findByText(pl.checkin.form.save);
  expect(screen.queryByText(pl.todayHint.none)).toBeNull();
  expect(
    screen.queryByRole("radiogroup", { name: pl.todayHint.reactions }),
  ).toBeNull();
});

const cycleHint = (platform: Platform) =>
  wireCycleHints(platform).hints.put({
    templateId: "t",
    contentVersion: 1,
    category: "space",
    date: "2026-11-11",
    text: "Własna wskazówka",
  });

it("shows both cards when both people have the cycle (FR-CYC-14)", async () => {
  const { platform } = await setupCheckin(true);
  const field = (value: string) => ({ value, hlc: "000000000000001-00000-a" });
  await wireCycleHints(platform).received.merge({
    entity: "Hint",
    id: "h1",
    op: "upsert",
    fields: {
      forDate: field("2026-11-11"),
      text: field("Tekst h1"),
      category: field("space"),
      status: field("scheduled"),
    },
  });
  await cycleHint(platform);
  const onOpenCycle = vi.fn();
  render(
    <PlatformProvider platform={platform}>
      <TodayScreen onOpenCycle={onOpenCycle} onOpenPlanner={vi.fn()} />
    </PlatformProvider>,
  );
  expect(await screen.findByText("Własna wskazówka")).toBeTruthy();
  expect(screen.getByText("Tekst h1")).toBeTruthy();
  expect(screen.getByText(pl.cycle.ownHint.title)).toBeTruthy();
});

it("has no card of the own hint without the cycle panel", async () => {
  const { platform } = await setupCheckin(true);
  await cycleHint(platform);
  showToday(platform);
  await screen.findByText(pl.checkin.form.save);
  expect(screen.queryByText(pl.cycle.ownHint.title)).toBeNull();
  expect(screen.queryByText("Własna wskazówka")).toBeNull();
});

it("shows the pause switch under the check-in card with a pair", async () => {
  const { platform } = await setupCheckin(true);
  showToday(platform);
  await waitFor(() => {
    const text = document.body.textContent;
    expect(text).toContain(pl.pause.hint);
    expect(text.indexOf(pl.pause.hint)).toBeGreaterThan(
      text.indexOf(pl.checkin.form.save),
    );
  });
});

it("has no pause switch without a pair", async () => {
  const { platform } = await setupCheckin(false);
  showToday(platform);
  await screen.findByText(pl.checkin.card.noPair);
  expect(screen.queryByText(pl.pause.hint)).toBeNull();
});

it("shows the pause on the card of the own hint after the switch", async () => {
  const { platform } = await setupCheckin(true);
  const cycleProfile = { ...profile, cycle: "yes" } as const;
  await createProfileRepository(platform.database).save(cycleProfile);
  await wireConsent(platform).consent.save({
    ...defaultConsent(cycleProfile),
    CYCLE_HINTS: true,
  });
  render(
    <PlatformProvider platform={platform}>
      <TodayScreen onOpenCycle={vi.fn()} onOpenPlanner={vi.fn()} />
    </PlatformProvider>,
  );
  expect(await screen.findByText(pl.cycle.ownHint.shared)).toBeTruthy();
  await press(pl.pause.label, "switch");
  expect(await screen.findByText(pl.cycle.ownHint.paused)).toBeTruthy();
});

it("shows the chores of today between the hints and the check-in card", async () => {
  const { platform } = await setupCheckin(true);
  await wireChores(platform).chores.add({
    title: "Zmywanie",
    rule: { kind: "daily" },
    assignment: { kind: "both" },
  });
  showToday(platform);
  await waitFor(() => {
    const text = document.body.textContent;
    expect(text).toContain("Zmywanie");
    expect(text.indexOf(pl.todayChores.title)).toBeLessThan(
      text.indexOf(pl.checkin.form.save),
    );
  });
});

it("shows the date of the clock above the title, not as a header", async () => {
  const { platform } = await setupCheckin(true);
  showToday(platform);
  const date = screen.getByText("środa, 11 listopada");
  expect(date.getAttribute("role")).toBeNull();
  expect(screen.getAllByRole("heading").map((h) => h.textContent)).toContain(
    pl.screens.today.title,
  );
  expect(screen.getAllByRole("heading")).not.toContain(date);
  expect(
    date.compareDocumentPosition(screen.getByText(pl.screens.today.title)) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  await screen.findByText(pl.checkin.form.save);
});

it("keeps the texts without a pair and without chores", async () => {
  const { platform } = await setupCheckin(false);
  showToday(platform);
  expect(await screen.findByText(pl.todayChores.none)).toBeTruthy();
  expect(await screen.findByText(pl.checkin.card.noPair)).toBeTruthy();
  expect(screen.getAllByText(pl.screens.today.title)).toHaveLength(1);
  expect(screen.getByText("środa, 11 listopada")).toBeTruthy();
});

const withPeriod = (platform: Platform) =>
  wireCycle(platform).savePeriod({
    id: "p1",
    startDate: "2026-11-09",
    endDate: null,
  });

const cyclePanel = (platform: Platform) =>
  render(
    <PlatformProvider platform={platform}>
      <TodayScreen onOpenCycle={vi.fn()} onOpenPlanner={vi.fn()} />
    </PlatformProvider>,
  );

it("shows the upcoming days card after the own hint with the cycle panel", async () => {
  const { platform } = await setupCheckin(true);
  await withPeriod(platform);
  cyclePanel(platform);
  const title = await screen.findByText(pl.expectations.title);
  const own = screen.getByText(pl.cycle.ownHint.title);
  expect(
    own.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  const text = document.body.textContent;
  expect(text.indexOf(pl.expectations.title)).toBeLessThan(
    text.indexOf(pl.todayChores.title),
  );
});

it("has no upcoming days card without the cycle panel", async () => {
  const { platform } = await setupCheckin(true);
  showToday(platform);
  await screen.findByText(pl.checkin.form.save);
  expect(screen.queryByText(pl.expectations.title)).toBeNull();
});

it("queues nothing for the sync when the cards and labels show", async () => {
  const { platform } = await setupCheckin(true);
  const cycleProfile = { ...profile, cycle: "yes" } as const;
  await createProfileRepository(platform.database).save(cycleProfile);
  await createCycleSettingsRepository(platform.database).save({
    unknown: false,
    lastPeriodStart: null,
    cycleLength: 28,
    periodLength: 5,
    seeded: true,
  });
  await wireConsent(platform).consent.save({
    ...defaultConsent(cycleProfile),
    CYCLE_HINTS: true,
    CYCLE_DETAIL: true,
  });
  const { detail } = wireCycleHints(platform);
  await detail.setTopic("cramps", true);
  // The generator drops what is not allowed, so the topic must be in force first.
  await waitFor(async () => {
    expect(await detail.allowedTopics()).toContain("cramps");
  });
  await wireCycleHints(platform).hints.put({
    templateId: "t",
    contentVersion: 1,
    category: "space",
    date: "2026-11-11",
    text: "Własna wskazówka",
    tier: "detailed",
    topic: "cramps",
  });
  await withPeriod(platform);
  const before = await platform.database.list("sync-outbox");
  cyclePanel(platform);
  await screen.findByText(pl.expectations.title);
  await screen.findByText(pl.cycleDetail.informational);
  expect(await platform.database.list("sync-outbox")).toEqual(before);
});
