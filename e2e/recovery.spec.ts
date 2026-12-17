import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  addChore,
  expectPaired,
  newUser,
  openTab,
  pair,
  startPair,
  type User,
} from "./support/app";
import {
  KEY_PATTERN,
  backupNow,
  enableBackup,
  finishRestore,
  restoreOnNewPhone,
  rotateKey,
} from "./support/backup";

const CHORE = "Podlać kwiaty";
const NOT_FOUND = "Nie ma kopii dla tego klucza";

/** Collects the URL and the body of every request to the backup endpoints. */
function watchBackupRequests(
  target: Page | BrowserContext,
  seen: string[] = [],
): string[] {
  target.on("request", (request) => {
    if (!request.url().includes("/v1/backups/")) return;
    const body = request.postDataBuffer()?.toString("utf8") ?? "";
    seen.push(`${request.method()} ${request.url()}\n${body}`);
  });
  return seen;
}

/** The key is a secret: neither the text nor a pair of its groups appears in `seen`. */
function expectNoKey(seen: string[], key: string) {
  // A single group (4 characters) matches the random base64 ciphertext in
  // about 1% of runs, so only the whole key and pairs of groups (8+ characters)
  // are checked, with and without dashes, in both cases.
  const groups = key.split("-");
  const pairs = groups.slice(1).map((group, i) => [groups[i], group].join("-"));
  const parts = [key, ...pairs].flatMap((part) => {
    const plain = part.replaceAll("-", "");
    return [part, plain, part.toLowerCase(), plain.toLowerCase()];
  });
  for (const request of seen) {
    for (const part of parts) expect(request).not.toContain(part);
  }
}

/** No backup request carries the key, the name or the chore of the person. */
function expectPrivate(requests: string[], key: string) {
  for (const request of requests) {
    expect(request).not.toContain("Anna");
    expect(request).not.toContain(CHORE);
  }
  expectNoKey(requests, key);
}

async function skipResharing(...pages: Page[]) {
  // Both the restored copy and the former partner's copy are now private.
  // Each person independently chooses not to share the chore again.
  for (const page of pages) {
    await expect(page.getByText("Co przenieść do wspólnych?")).toBeVisible();
    await page.getByRole("button", { name: "Pomiń", exact: true }).click();
  }
}

test("a new phone restores private data and the pair is made again", async ({
  browser,
}) => {
  // Two onboardings, two pairs and a restore take longer than the default 30 s.
  test.setTimeout(120_000);
  const anna = await newUser(browser, "Anna", "feminine");
  const bartek = await newUser(browser, "Bartek", "masculine");
  let phone: Page | undefined;
  try {
    const seen = watchBackupRequests(anna.page);
    const key = await enableBackup(anna.page);
    expect(key).toMatch(KEY_PATTERN);
    await pair(anna, bartek);
    await addChore(anna.page, CHORE);
    await openTab(bartek.page, "Planer");
    await expect(bartek.page.getByText(CHORE).first()).toBeVisible({
      timeout: 30_000,
    });
    await backupNow(anna.page);
    expect(seen.length).toBeGreaterThan(0);
    // After "Zamknij" the key is gone from the page.
    expect(await anna.page.content()).not.toContain(key);

    // The new phone is watched from before its first navigation: the search,
    // the download and the retirement of the old device are all covered.
    const phoneSeen: string[] = [];
    phone = await restoreOnNewPhone(browser, key, (context) =>
      watchBackupRequests(context, phoneSeen),
    );
    await expect(phone.getByText(/^Znaleziono kopię z/)).toBeVisible();
    await finishRestore(phone);
    await openTab(phone, "Planer");
    await expect(phone.getByText(CHORE).first()).toBeVisible();

    await openTab(bartek.page, "Ustawienia");
    await expect(bartek.page.getByText("Para została rozłączona")).toBeVisible({
      timeout: 30_000,
    });

    const newAnna: User = {
      name: "Anna",
      context: phone.context(),
      page: phone,
    };
    await startPair(newAnna, bartek);
    await skipResharing(phone, bartek.page);
    await expectPaired(newAnna, bartek);
    await expectPaired(bartek, newAnna);

    expect(phoneSeen.length).toBeGreaterThan(0);
    for (const requests of [seen, phoneSeen]) expectPrivate(requests, key);
  } finally {
    await anna.context.close();
    await bartek.context.close();
    await phone?.context().close();
  }
});

test("a mistyped key is refused without the network, a missing backup is reported", async ({
  browser,
}) => {
  const anna = await newUser(browser, "Anna", "feminine");
  let phone: Page | undefined;
  try {
    const gone = await enableBackup(anna.page);
    await anna.page.getByRole("button", { name: "Usuń kopię" }).click();
    await anna.page.getByRole("button", { name: "Tak, usuń kopię" }).click();
    await expect(
      anna.page.getByRole("button", { name: "Włącz kopię", exact: true }),
    ).toBeVisible();
    const key = await enableBackup(anna.page);

    phone = await restoreOnNewPhone(browser, gone);
    await expect(phone.getByText(NOT_FOUND)).toBeVisible();

    const seen = watchBackupRequests(phone);
    const last = key.at(-1) === "A" ? "B" : "A";
    await phone
      .getByLabel("Klucz odzyskiwania", { exact: true })
      .fill(key.slice(0, -1) + last);
    await phone.getByRole("button", { name: "Szukaj kopii" }).click();
    await expect(phone.getByText("Ten klucz jest niepoprawny")).toBeVisible();
    expect(seen).toEqual([]);
  } finally {
    await anna.context.close();
    await phone?.context().close();
  }
});

test("removing the backup makes its key useless", async ({ browser }) => {
  const anna = await newUser(browser, "Anna", "feminine");
  let phone: Page | undefined;
  try {
    const key = await enableBackup(anna.page);
    await anna.page.getByRole("button", { name: "Usuń kopię" }).click();
    await anna.page.getByRole("button", { name: "Tak, usuń kopię" }).click();
    await expect(
      anna.page.getByRole("button", { name: "Włącz kopię", exact: true }),
    ).toBeVisible();
    phone = await restoreOnNewPhone(browser, key);
    await expect(phone.getByText(NOT_FOUND)).toBeVisible();
  } finally {
    await anna.context.close();
    await phone?.context().close();
  }
});

test("rotating the key retires the old one", async ({ browser }) => {
  const anna = await newUser(browser, "Anna", "feminine");
  let old: Page | undefined;
  let fresh: Page | undefined;
  try {
    const oldKey = await enableBackup(anna.page);
    const newKey = await rotateKey(anna.page);
    expect(newKey).not.toBe(oldKey);
    old = await restoreOnNewPhone(browser, oldKey);
    await expect(old.getByText(NOT_FOUND)).toBeVisible();
    fresh = await restoreOnNewPhone(browser, newKey);
    await expect(fresh.getByText(/^Znaleziono kopię z/)).toBeVisible();
  } finally {
    await anna.context.close();
    await old?.context().close();
    await fresh?.context().close();
  }
});
