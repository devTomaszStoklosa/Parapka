import { expect, test } from "@playwright/test";

import { newUser, openTab } from "./support/app";
import { fitsWidth } from "./support/layout";

for (const width of [320, 390]) {
  test(`pairing screens fit ${String(width)} px`, async ({ browser }) => {
    const a = await newUser(browser, "Anna", "feminine");
    const b = await newUser(browser, "Bartek", "masculine");
    try {
      for (const user of [a, b]) {
        await user.page.setViewportSize({ width, height: 640 });
      }
      await openTab(a.page, "Ustawienia");
      await a.page.getByRole("button", { name: "Zaproś partnera" }).click();
      await a.page.getByRole("button", { name: "Kopiuj link" }).click();
      await expect(a.page.getByText("Link skopiowany.")).toBeVisible();
      expect(await fitsWidth(a.page)).toBe(true);
      const link = await a.page.evaluate(() => navigator.clipboard.readText());

      await b.page.goto(link);
      for (const user of [a, b]) {
        await expect(
          user.page.getByRole("img", { name: /^\d( \d){5}$/ }),
        ).toBeVisible();
        expect(await fitsWidth(user.page)).toBe(true);
      }
      for (const user of [a, b]) {
        await user.page
          .getByRole("button", { name: "Kody są takie same" })
          .click();
        await user.page.getByRole("button", { name: "Zapisz wybór" }).click();
      }
      for (const [user, partner] of [
        [a, b],
        [b, a],
      ] as const) {
        await openTab(user.page, "Ustawienia");
        await expect(
          user.page.getByText(`Jesteście w parze z ${partner.name}.`),
        ).toBeVisible();
      }
    } finally {
      await a.context.close();
      await b.context.close();
    }
  });
}
