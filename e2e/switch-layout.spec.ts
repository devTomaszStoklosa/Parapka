import { expect, test } from "@playwright/test";

import { newUser, openTab } from "./support/app";
import { fitsWidth } from "./support/layout";

const MIN_TARGET = 44;

test("the notification switches in Settings fit 320 px", async ({
  browser,
}) => {
  const a = await newUser(browser, "Anna", "feminine");
  try {
    const page = a.page;
    await page.setViewportSize({ width: 320, height: 640 });
    await openTab(page, "Ustawienia");
    const switches = page.getByRole("checkbox");
    await expect(switches.first()).toBeVisible();
    expect(await fitsWidth(page)).toBe(true);
    for (const box of await switches.all()) {
      const size = await box.boundingBox();
      expect(size?.height ?? 0).toBeGreaterThanOrEqual(MIN_TARGET);
    }
  } finally {
    await a.context.close();
  }
});
