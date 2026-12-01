import { expect, test } from "@playwright/test";

import type { Page } from "@playwright/test";

import { openTab, WEB_URL } from "./support/app";
import { fitsWidth } from "./support/layout";

async function next(page: Page, label = "Dalej") {
  await page.getByRole("button", { name: label, exact: true }).click();
}

/** Onboarding of an adult with a cycle of the default lengths and no PIN. */
async function onboardWithCycle(page: Page) {
  await page.getByLabel("Imię", { exact: true }).fill("Anna");
  await next(page);
  await page.getByRole("radio", { name: /^Żeńskiej/ }).click();
  await next(page);
  await page.getByRole("checkbox", { name: /^Potwierdzam/ }).click();
  await next(page);
  await page.getByRole("radio", { name: "1–3 lata" }).click();
  await next(page);
  await page.getByRole("radio", { name: "Nie", exact: true }).click();
  await next(page);
  await next(page);
  await page.getByRole("radio", { name: "Tak, mam cykl" }).click();
  await next(page);
  await page.getByRole("checkbox", { name: "Rozumiem" }).click();
  await next(page);
  await page
    .getByRole("checkbox", { name: "Nie wiem, zostaw wartości domyślne" })
    .click();
  await next(page);
  await page.getByRole("button", { name: "Pomiń na razie" }).click();
  await next(page);
  await next(page, "Zaczynamy");
  await expect(page.getByRole("tab", { name: "Cykl" })).toBeVisible();
}

test("the Cycle screen with the wellbeing form fits 320 px", async ({
  browser,
}) => {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(WEB_URL);
    await onboardWithCycle(page);
    await openTab(page, "Cykl");
    await expect(page.getByText("Zawsze prywatne")).toBeVisible();
    expect(await fitsWidth(page)).toBe(true);

    await page.getByRole("radio", { name: "Energia: 3 z 5" }).click();
    await page.getByRole("checkbox", { name: "Skurcze" }).click();
    await expect(
      page.getByRole("checkbox", { name: "Skurcze" }),
    ).toHaveAttribute("aria-checked", "true");
    await page.getByText("Zawsze prywatne").scrollIntoViewIfNeeded();
    expect(await fitsWidth(page)).toBe(true);
  } finally {
    await context.close();
  }
});
