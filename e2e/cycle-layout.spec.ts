import { expect, test } from "@playwright/test";

import { openTab, WEB_URL } from "./support/app";
import { onboardWithCycle } from "./support/cycle";
import { fitsWidth } from "./support/layout";

test("the Cycle screen with the wellbeing form fits 320 px", async ({
  browser,
}) => {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(WEB_URL);
    await onboardWithCycle(page, "Anna");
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
