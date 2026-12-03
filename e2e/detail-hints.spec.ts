import { expect, test, type Page } from "@playwright/test";

import { newUser, openTab, pair } from "./support/app";
import {
  anyOf,
  crampsTexts,
  enableCycleHints,
  enableDetailConsent,
  expectFits,
  expectTouchTarget,
  INFORMATIONAL,
  saveCrampsEntry,
  setTopic,
} from "./support/cycle";

const TOPIC = "Bóle brzucha";
const SYNC = { timeout: 20_000 };
const WIDTHS = [
  { width: 390, height: 844 },
  { width: 320, height: 568 },
];

const texts = anyOf(crampsTexts());

/** Step 1: the preview of the topic, before it is on. */
async function previewBeforeTopic(pa: Page) {
  await enableCycleHints(pa);
  await enableDetailConsent(pa);
  await expect(pa.getByText("Tak zobaczy to partner:").first()).toBeVisible();
  await expect(pa.getByText(texts).first()).toBeVisible();
  await expect(pa.getByText(INFORMATIONAL).first()).toBeVisible();
  await expect(
    pa.getByText(/^Partner zobaczy, że wskazówka jest szczegółowa/),
  ).toBeVisible();
  await expectTouchTarget(pa, "Pokazuj partnerowi szczegółowe wskazówki");
  await expectTouchTarget(pa, TOPIC);
  await expectFits(pa);
}

/** Step 2: the hint of the topic reaches the partner, with the label. */
async function hintReachesPartner(pa: Page, pb: Page) {
  await setTopic(pa, TOPIC, true);
  await saveCrampsEntry(pa);
  await openTab(pb, "Dziś");
  const hint = pb.getByText(texts);
  await expect(hint).toBeVisible(SYNC);
  await expect(pb.getByText(INFORMATIONAL)).toBeVisible();
  expect(await hint.textContent()).not.toMatch(/okres|\d{4}|faz/i);
  await expectFits(pb);
}

/** Step 3: skip and restore. */
async function skipAndRestore(pa: Page, pb: Page) {
  await openTab(pa, "Dziś");
  await pa.getByRole("button", { name: "Pomiń dzisiejszą" }).click();
  // A skipped day looks like a pause: without history B has no card at all.
  await expect(pb.getByText(texts)).toHaveCount(0, SYNC);
  await expect(pb.getByText(INFORMATIONAL)).toHaveCount(0);
  await pa.getByRole("button", { name: "Przywróć" }).click();
  await expect(pb.getByText(texts)).toBeVisible(SYNC);
  await expect(pb.getByText(INFORMATIONAL)).toBeVisible();
  await expectFits(pa);
}

/** Step 4: turning the topic off withdraws it; a basic hint takes its place. */
async function withdrawTopic(pa: Page, pb: Page) {
  await setTopic(pa, TOPIC, false);
  await expectFits(pa);
  // The hint of the topic goes first; a basic hint takes its place.
  await expect(pb.getByText(texts)).toHaveCount(0, SYNC);
  await expect(
    pb.getByRole("heading", { name: /^Wskazówka na dziś/ }),
  ).toBeVisible(SYNC);
  await expect(pb.getByText("Dziś brak wskazówki")).toHaveCount(0);
  await expect(pb.getByText(INFORMATIONAL)).toHaveCount(0);
  const history = pb.getByRole("button", { name: "Poprzednie wskazówki" });
  if (await history.isVisible()) await history.click();
  await expect(pb.getByText(texts)).toHaveCount(0);
  await openTab(pa, "Dziś");
  await expect(pa.getByText(texts)).toHaveCount(0);
  await expectFits(pb);
  await expectFits(pa);
}

for (const viewport of WIDTHS) {
  test(`detailed hints, from the preview to withdrawal, at ${String(viewport.width)} px`, async ({
    browser,
  }) => {
    const a = await newUser(browser, "Anna", "feminine", {
      viewport,
      withCycle: true,
    });
    const b = await newUser(browser, "Bartek", "masculine", { viewport });
    try {
      await pair(a, b);
      await previewBeforeTopic(a.page);
      await hintReachesPartner(a.page, b.page);
      await skipAndRestore(a.page, b.page);
      await withdrawTopic(a.page, b.page);
    } finally {
      await a.context.close();
      await b.context.close();
    }
  });
}
