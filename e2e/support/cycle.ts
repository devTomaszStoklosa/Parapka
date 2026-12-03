import { expect, type Page } from "@playwright/test";

import { readFileSync } from "node:fs";

import { onboard, openTab, type Form } from "./app";
import { fitsWidth } from "./layout";

const TEMPLATES = new URL(
  "../../content/hint-templates-detailed-cramps.json",
  import.meta.url,
);

export const INFORMATIONAL = "Treści orientacyjne, nie porada medyczna";

/** Onboarding of an adult with a cycle of the default lengths and no PIN. */
export function onboardWithCycle(
  page: Page,
  name: string,
  form: Form = "feminine",
) {
  return onboard(page, name, form, true);
}

/** The feminine texts of the detailed templates of the "cramps" topic. */
export function crampsTexts(): string[] {
  const library = JSON.parse(readFileSync(TEMPLATES, "utf8")) as {
    entries: { topic: string; text: { feminine: string } }[];
  };
  return library.entries
    .filter((entry) => entry.topic === "cramps")
    .map((entry) => entry.text.feminine);
}

/** A matcher for any of the texts, whole text only. */
export function anyOf(texts: readonly string[]): RegExp {
  const escaped = texts.map((text) =>
    text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
  );
  return new RegExp(`^(${escaped.join("|")})$`);
}

/** Turns on a switch or checkbox by its name and waits until it is on. */
async function turnOn(page: Page, role: "checkbox" | "switch", name: RegExp) {
  const control = page.getByRole(role, { name });
  await control.click();
  await expect(control).toBeChecked();
}

/** Settings → Prywatność: the consent to the cycle hints. */
export async function enableCycleHints(page: Page) {
  await openTab(page, "Ustawienia");
  await turnOn(page, "checkbox", /^Wskazówki dotyczące cyklu/);
}

/** Settings → the main switch of the detailed hints. */
export async function enableDetailConsent(page: Page) {
  await openTab(page, "Ustawienia");
  await turnOn(page, "switch", /^Pokazuj partnerowi szczegółowe wskazówki/);
}

/** Settings → the switch of one detailed topic, by its label. */
export async function setTopic(page: Page, topic: string, on: boolean) {
  await openTab(page, "Ustawienia");
  const control = page.getByRole("switch", { name: topic, exact: true });
  if ((await control.isChecked()) !== on) await control.click();
  if (on) await expect(control).toBeChecked();
  else await expect(control).not.toBeChecked();
}

/** The hints need a saved period; it is saved after the entry (see `saveCrampsEntry`). */
export async function startPeriodToday(page: Page) {
  await openTab(page, "Cykl");
  await page
    .getByRole("button", { name: "Miesiączka zaczęła się dziś" })
    .click();
  await expect(
    page.getByRole("button", { name: "Miesiączka zaczęła się dziś" }),
  ).toHaveCount(0);
}

/** A well-being entry with the tag "Skurcze", energy, mood and tension 3. */
export async function saveCrampsEntry(page: Page) {
  await openTab(page, "Cykl");
  await page.getByRole("radio", { name: "Energia: 3 z 5" }).click();
  await page.getByRole("radio", { name: "Nastrój: 3 z 5" }).click();
  await page.getByRole("radio", { name: "Napięcie: 3 z 5" }).click();
  await page.getByRole("checkbox", { name: "Skurcze" }).click();
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  await expect(page.getByText("Zapisano.")).toBeVisible();
  // The hint of today is made once, when the first period is saved, so the
  // entry has to be there already.
  await startPeriodToday(page);
}

/** The page has no horizontal scroll. */
export async function expectFits(page: Page) {
  expect(await fitsWidth(page)).toBe(true);
}

/** The row of the switch with this label is at least 44 px in both ways. */
export async function expectTouchTarget(page: Page, label: string) {
  const row = page.getByText(label, { exact: true }).locator("..");
  const box = await row.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
}
