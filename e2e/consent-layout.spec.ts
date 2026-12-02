import { expect, test, type Page } from "@playwright/test";

import { newUser, openTab } from "./support/app";
import { fitsWidth } from "./support/layout";

const MIN_TARGET = 44;

async function expectSwitchesFit(page: Page) {
  const switches = page.getByRole("checkbox");
  await expect(switches.first()).toBeVisible();
  expect(await fitsWidth(page)).toBe(true);
  for (const box of await switches.all()) {
    const size = await box.boundingBox();
    expect(size?.height ?? 0).toBeGreaterThanOrEqual(MIN_TARGET);
  }
}

test("consent and privacy settings fit 320 px with 44 px switches", async ({
  browser,
}) => {
  const a = await newUser(browser, "Anna", "feminine");
  const b = await newUser(browser, "Bartek", "masculine");
  try {
    for (const user of [a, b]) {
      await user.page.setViewportSize({ width: 320, height: 640 });
    }
    await openTab(a.page, "Ustawienia");
    await a.page.getByRole("button", { name: "Zaproś partnera" }).click();
    await a.page.getByRole("button", { name: "Kopiuj link" }).click();
    await expect(a.page.getByText("Link skopiowany.")).toBeVisible();
    await b.page.goto(
      await a.page.evaluate(() => navigator.clipboard.readText()),
    );
    for (const user of [a, b]) {
      await user.page
        .getByRole("button", { name: "Kody są takie same" })
        .click();
      await expect(
        user.page.getByRole("heading", { name: "Zawsze tylko u Ciebie" }),
      ).toBeVisible();
      await expectSwitchesFit(user.page);
      await user.page.getByRole("button", { name: "Zapisz wybór" }).click();
    }
    await openTab(a.page, "Ustawienia");
    await expect(a.page.getByText("Prywatność", { exact: true })).toBeVisible();
    await expectSwitchesFit(a.page);
  } finally {
    await a.context.close();
    await b.context.close();
  }
});
