// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import type { ContentChange } from "@parapka/protocol";
import { afterEach, expect, it } from "vitest";

import { wireCycleHints } from "../cycle/wiring";
import { pl } from "../i18n/pl";
import { PlatformProvider } from "../platform/context";
import { setup, useSodium } from "../chores/planner-test-support";
import { PartnerHintCard } from "./PartnerHintCard";

useSodium();
afterEach(cleanup);

const label = pl.cycleDetail.informational;

const hint = (tier?: string, forDate = "2026-11-11"): ContentChange => {
  const field = (value: string) => ({ value, hlc: "000000000000001-00000-a" });
  return {
    entity: "Hint",
    id: "h1",
    op: "upsert",
    fields: {
      forDate: field(forDate),
      text: field("Tekst h1"),
      category: field("space"),
      status: field("scheduled"),
      ...(tier === undefined ? {} : { tier: field(tier) }),
    },
  };
};

async function show(changes: ContentChange[]) {
  const { platform } = await setup(true);
  for (const change of changes) {
    await wireCycleHints(platform).received.merge(change);
  }
  const view = render(
    <PlatformProvider platform={platform}>
      <PartnerHintCard />
    </PlatformProvider>,
  );
  await act(() => Promise.resolve());
  return view;
}

it("puts the label under the text of a detailed hint, as the only difference", async () => {
  const basic = await show([hint("basic")]);
  await screen.findByText("Tekst h1");
  const basicText = basic.container.textContent;
  cleanup();

  const view = await show([hint("detailed")]);
  await screen.findByText("Tekst h1");
  const text = view.container.textContent;
  expect(screen.getByText(label)).toBeTruthy();
  expect(text.indexOf(label)).toBeGreaterThan(text.indexOf("Tekst h1"));
  expect(text.replace(label, "")).toBe(basicText);
  expect(text.toLowerCase()).not.toContain("szczegółow");
});

it("has no label under a basic hint nor under one without a tier", async () => {
  await show([hint("basic")]);
  await screen.findByText("Tekst h1");
  expect(screen.queryByText(label)).toBeNull();
  cleanup();

  await show([hint()]);
  await screen.findByText("Tekst h1");
  expect(screen.queryByText(label)).toBeNull();
});

it("has no label without a hint of today", async () => {
  await show([hint("detailed", "2026-11-10")]);
  await waitFor(() => {
    expect(screen.getByText(pl.todayHint.none)).toBeTruthy();
  });
  expect(screen.queryByText(label)).toBeNull();
});
