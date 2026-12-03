// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, expect, it, vi } from "vitest";

import { createMemoryDatabase } from "../data/memory-database";
import type { Profile } from "../data/profile";
import { createProfileRepository } from "../data/profile-repository";
import {
  findPhrases,
  parseForbiddenLists,
} from "../../../../packages/content/src/forbidden";
import forbiddenPhrases from "../../../../content/forbidden-phrases.json";
import { pl } from "../i18n/pl";
import { createConsentRepository } from "./consent-repository";
import { PairingScreen } from "../pairing/PairingScreen";
import { ConsentScreen } from "./ConsentScreen";

const c = pl.consent;

afterEach(cleanup);

async function open(cycle: Profile["cycle"], shareGoals = false) {
  const database = createMemoryDatabase();
  const profiles = createProfileRepository(database);
  await profiles.save({
    cycle,
    shareGoalsWithPartner: shareGoals,
  } as Profile);
  const consent = createConsentRepository({
    database,
    clock: { nowMs: () => 42 },
    profiles,
  });
  const onSaved = vi.fn();
  await act(async () => {
    render(
      <ConsentScreen consent={consent} profiles={profiles} onSaved={onSaved} />,
    );
    await Promise.resolve();
  });
  return { consent, onSaved };
}

const checkbox = (category: keyof typeof c.categories) =>
  screen.queryByRole("checkbox", { name: c.categories[category].title });

it("shows the categories with descriptions and the notes", async () => {
  await open("yes");
  for (const category of Object.values(c.categories)) {
    expect(screen.getByRole("checkbox", { name: category.title })).toBeTruthy();
    expect(screen.getByText(category.description)).toBeTruthy();
  }
  expect(screen.getByText(c.always)).toBeTruthy();
  expect(screen.getByText(c.deletion)).toBeTruthy();
  expect(checkbox("SHARED_CHORES")?.getAttribute("aria-checked")).toBe("true");
  expect(checkbox("CHECKIN")?.getAttribute("aria-checked")).toBe("false");
});

it("hides cycle hints from a person without a cycle", async () => {
  await open("no");
  expect(checkbox("CYCLE_HINTS")).toBeNull();
  expect(checkbox("CHECKIN")).toBeTruthy();
});

it("starts goals from the onboarding switch", async () => {
  await open("no", true);
  expect(checkbox("ONBOARDING_GOALS")?.getAttribute("aria-checked")).toBe(
    "true",
  );
});

it("saves the chosen states with the date", async () => {
  const { consent, onSaved } = await open("yes");
  fireEvent.click(checkbox("CHECKIN") as HTMLElement);
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: c.save }));
    await Promise.resolve();
  });
  expect(onSaved).toHaveBeenCalledOnce();
  const record = await consent.current();
  expect(record?.states.CHECKIN).toBe(true);
  expect(record?.states.SHARED_MENTAL_LOAD).toBe(true);
  expect(record?.savedAtMs).toBe(42);
});

it("says so when the consent cannot be saved", async () => {
  const consent = { save: vi.fn(() => Promise.reject(new Error("disk"))) };
  const onSaved = vi.fn();
  await act(async () => {
    render(
      <ConsentScreen
        consent={consent}
        profiles={{ get: () => Promise.resolve(null) }}
        onSaved={onSaved}
      />,
    );
    await Promise.resolve();
  });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: c.save }));
    await Promise.resolve();
  });
  expect(screen.getByRole("alert").textContent).toBe(c.saveFailed);
  expect(onSaved).not.toHaveBeenCalled();
});

it("is asked of a confirmed pair that has no consent yet", async () => {
  const { consent } = await open("no");
  cleanup();
  const unused = {} as never;
  const pair = { state: "confirmed" } as never;
  await act(async () => {
    render(
      <PairingScreen
        inviter={unused}
        acceptor={unused}
        pairs={{ current: () => Promise.resolve(pair) }}
        consent={consent}
        profiles={{ get: () => Promise.resolve(null) }}
        partner={{
          get: () => Promise.resolve(null),
          subscribe: () => () => undefined,
        }}
        loadSafetyCode={() => Promise.resolve("")}
        disconnect={{
          state: () => Promise.resolve("none"),
          acknowledge: () => Promise.resolve(),
          subscribe: () => () => undefined,
        }}
        onDisconnect={() => Promise.resolve()}
        pause={{
          isPaused: () => Promise.resolve(false),
          setPaused: () => Promise.resolve(),
          subscribe: () => () => undefined,
        }}
      />,
    );
    await Promise.resolve();
    await Promise.resolve();
  });
  expect(screen.getByText(c.title)).toBeTruthy();
  expect(screen.queryByText(pl.pairing.paired)).toBeNull();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: c.save }));
    await Promise.resolve();
  });
  expect(screen.getByText(pl.pairing.paired)).toBeTruthy();
});

async function openPaired(partner: { get: () => Promise<unknown> }) {
  const unused = {} as never;
  await act(async () => {
    render(
      <PairingScreen
        inviter={unused}
        acceptor={unused}
        pairs={{
          current: () => Promise.resolve({ state: "confirmed" } as never),
        }}
        consent={{ canSync: () => Promise.resolve(true), save: vi.fn() }}
        profiles={{ get: () => Promise.resolve(null) }}
        partner={{ subscribe: () => () => undefined, ...partner } as never}
        loadSafetyCode={() => Promise.resolve("")}
        disconnect={{
          state: () => Promise.resolve("none"),
          acknowledge: () => Promise.resolve(),
          subscribe: () => () => undefined,
        }}
        onDisconnect={() => Promise.resolve()}
        pause={{
          isPaused: () => Promise.resolve(false),
          setPaused: () => Promise.resolve(),
          subscribe: () => () => undefined,
        }}
      />,
    );
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

it("names the partner on the Pair screen once the profile arrived", async () => {
  await openPaired({
    get: () => Promise.resolve({ name: "Ola", form: "feminine", goals: null }),
  });
  expect(screen.getByText("Jesteście w parze z Ola.")).toBeTruthy();
});

it("shows the plain text while the partner profile is missing or unreadable", async () => {
  await openPaired({ get: () => Promise.resolve(null) });
  expect(screen.getByText(pl.pairing.paired)).toBeTruthy();
  cleanup();
  await openPaired({ get: () => Promise.reject(new Error("disk")) });
  expect(screen.getByText(pl.pairing.paired)).toBeTruthy();
});

it("says so when the profile cannot be read", async () => {
  await act(async () => {
    render(
      <ConsentScreen
        consent={{ save: vi.fn() }}
        profiles={{ get: () => Promise.reject(new Error("disk")) }}
        onSaved={vi.fn()}
      />,
    );
    await Promise.resolve();
    await Promise.resolve();
  });
  expect(screen.getByRole("alert").textContent).toBe(c.saveFailed);
});

const SPEC = readFileSync(resolve(process.cwd(), "spec.md"), "utf8");

/** The rows of the table in spec 4.1: data, what the partner sees, default. */
function specRows() {
  const section = SPEC.split("### 4.1")[1]?.split("### 4.2")[0] ?? "";
  return section
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .slice(2)
    .map((line) =>
      line
        .split("|")
        .map((cell) => cell.trim())
        .slice(1, 4),
    );
}

const LOCAL_ROWS = {
  cycleDates: "Daty miesiączki, fazy, prognozy",
  wellbeing: "Wpisy samopoczucia, ochota, notatki",
  deviceSettings: "Blokada, PIN, ustawienia powiadomień",
} as const;

it("lists on the dark card only data that spec 4.1 says is never shared", async () => {
  await open("yes");
  const items = Object.keys(pl.consent.alwaysLocal).filter(
    (key) => key !== "title",
  );
  expect(items.sort()).toEqual(Object.keys(LOCAL_ROWS).sort());
  const rows = specRows();
  for (const [item, data] of Object.entries(LOCAL_ROWS)) {
    const row = rows.find(([name]) => name === data);
    expect(row?.[2]).toMatch(/^nic/);
    expect(row?.[2]).not.toMatch(/chyba że/);
    const text = c.alwaysLocal[item as keyof typeof LOCAL_ROWS];
    expect(screen.getByText(`• ${text}`)).toBeTruthy();
  }
  expect(
    screen.getByRole("heading", { name: c.alwaysLocal.title }),
  ).toBeTruthy();
});

it("does not call a shareable category local-only (spec 4.1)", () => {
  const { medical, sexual } = parseForbiddenLists(forbiddenPhrases);
  const texts = Object.entries(c.alwaysLocal).map(([, text]) => text);
  const shareable = Object.values(c.categories).map((x) => x.title);
  for (const text of texts) {
    for (const title of shareable) expect(text).not.toContain(title);
    expect(findPhrases(text, [...medical, ...sexual])).toEqual([]);
  }
});

it("starts with hints and check-in off and chores and items on", async () => {
  await open("yes");
  const state = (category: keyof typeof c.categories) =>
    checkbox(category)?.getAttribute("aria-checked");
  expect(state("CYCLE_HINTS")).toBe("false");
  expect(state("CHECKIN")).toBe("false");
  expect(state("SHARED_CHORES")).toBe("true");
  expect(state("SHARED_MENTAL_LOAD")).toBe("true");
});

it("shows an example hint only while cycle hints are on", async () => {
  await open("yes");
  expect(screen.queryByText(c.hintPreview)).toBeNull();
  fireEvent.click(checkbox("CYCLE_HINTS") as HTMLElement);
  expect(screen.getByText(c.hintPreview)).toBeTruthy();
});

it("tells a person with a cycle what the partner sees, and no one else", async () => {
  await open("yes");
  const sentence = pl.cycleDetail.consentSentence;
  const { medical, sexual } = parseForbiddenLists(forbiddenPhrases);
  expect(screen.getByText(sentence)).toBeTruthy();
  expect(findPhrases(sentence, [...medical, ...sexual])).toEqual([]);
  cleanup();
  await open("no");
  expect(screen.queryByText(sentence)).toBeNull();
});
