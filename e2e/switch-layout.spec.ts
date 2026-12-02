import { expect, test } from "@playwright/test";

import { newUser, openTab } from "./support/app";
import { fitsWidth } from "./support/layout";

test("the notification switches in Settings fit 320 px", async ({
  browser,
}) => {
  const a = await newUser(browser, "Anna", "feminine");
  try {
    const page = a.page;
    await page.setViewportSize({ width: 320, height: 640 });
    await openTab(page, "Ustawienia");
    const switches = page.getByRole("switch");
    await expect(switches.first()).toBeVisible();
    expect(await fitsWidth(page)).toBe(true);
  } finally {
    await a.context.close();
  }
});
