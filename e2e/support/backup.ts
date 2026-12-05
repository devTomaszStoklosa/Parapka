import {
  expect,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";

import { openTab, WEB_URL } from "./app";

/** The recovery key as shown once: groups of four, the last one of two. */
export const KEY_PATTERN = /^[0-9A-Z]{4}(-[0-9A-Z]{2,4})+$/;

/** The first relay backup upload can take a poll or two. */
const BACKUP_TIMEOUT_MS = 15_000;

/** Reads the key shown by the setup or the rotation and retypes the asked groups. */
async function copyKey(page: Page): Promise<string> {
  const text = page.getByText(KEY_PATTERN);
  await expect(text).toBeVisible();
  const key = (await text.textContent()) ?? "";
  await page.getByRole("button", { name: "Zapisałem klucz" }).click();
  const groups = key.split("-");
  const fields = page.getByLabel(/^Grupa \d+$/);
  await expect(fields).toHaveCount(3);
  for (const field of await fields.all()) {
    const label = (await field.getAttribute("aria-label")) ?? "";
    const number = Number(/\d+/.exec(label)?.[0]);
    await field.fill((groups[number - 1] ?? "").toLowerCase());
  }
  return key;
}

/** Settings → "Włącz kopię" → consent → key → retyped groups; returns the key. */
export async function enableBackup(page: Page): Promise<string> {
  await openTab(page, "Ustawienia");
  await page.getByRole("button", { name: "Włącz kopię", exact: true }).click();
  await page.getByRole("button", { name: "Rozumiem, dalej" }).click();
  const key = await copyKey(page);
  await page.getByRole("button", { name: "Włącz kopię", exact: true }).click();
  await expect(page.getByText("Kopia jest włączona")).toBeVisible({
    timeout: BACKUP_TIMEOUT_MS,
  });
  await page.getByRole("button", { name: "Zamknij", exact: true }).click();
  return key;
}

/** Rotates the key in Settings; returns the new key. */
export async function rotateKey(page: Page): Promise<string> {
  await openTab(page, "Ustawienia");
  await page.getByRole("button", { name: "Zmień klucz odzyskiwania" }).click();
  await page.getByRole("button", { name: "Utwórz nowy klucz" }).click();
  const key = await copyKey(page);
  await page.getByRole("button", { name: "Zmień klucz", exact: true }).click();
  await expect(page.getByText("Klucz został zmieniony")).toBeVisible({
    timeout: BACKUP_TIMEOUT_MS,
  });
  return key;
}

/** "Utwórz kopię teraz" from Settings. */
export async function backupNow(page: Page) {
  await openTab(page, "Ustawienia");
  await page.getByRole("button", { name: "Utwórz kopię teraz" }).click();
  await expect(page.getByText("Kopia została zapisana.")).toBeVisible({
    timeout: BACKUP_TIMEOUT_MS,
  });
}

/** Types `key` on the first screen of a new phone and searches; stops at the result. */
export async function searchBackup(page: Page, key: string) {
  await page.getByRole("button", { name: "Mam kopię" }).click();
  await page.getByLabel("Klucz odzyskiwania", { exact: true }).fill(key);
  await page.getByRole("button", { name: "Szukaj kopii" }).click();
}

/**
 * A new phone (own context, own IndexedDB) that searched for the backup of `key`.
 * `watch` runs on the context before the first navigation, to observe every request.
 */
export async function restoreOnNewPhone(
  browser: Browser,
  key: string,
  watch?: (context: BrowserContext) => void,
): Promise<Page> {
  const context = await browser.newContext();
  watch?.(context);
  await context.grantPermissions(
    ["clipboard-read", "clipboard-write", "notifications"],
    { origin: WEB_URL },
  );
  const page = await context.newPage();
  await page.goto(WEB_URL);
  await searchBackup(page, key);
  return page;
}

/** Restores without a PIN and enters the app. */
export async function finishRestore(page: Page) {
  await page.getByRole("button", { name: "Przywróć bez PIN-u" }).click();
  await expect(page.getByText("Dane zostały przywrócone")).toBeVisible();
  await page.getByRole("button", { name: "Przejdź do aplikacji" }).click();
  await expect(page.getByRole("tab", { name: "Ustawienia" })).toBeVisible();
}
