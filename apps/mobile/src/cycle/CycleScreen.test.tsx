// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createCycleSettingsRepository } from "../data/cycle-settings";
import { pl } from "../i18n/pl";
import { loadContent } from "./content";
import {
  cycleOf,
  saveForm,
  setup,
  show,
  useSodium,
} from "./cycle-screen-test-support";

vi.mock("./content", async (original) => {
  const actual = await original<typeof import("./content")>();
  return { ...actual, loadContent: vi.fn(actual.loadContent) };
});

useSodium();
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// The clock of the support is 2026-11-11, noon.
const period = (id: string, startDate: string) => ({
  id,
  startDate,
  endDate: null,
});

describe("the cycle screen", () => {
  it("asks for the start of the last period when there is none", async () => {
    const { platform } = await setup(false);
    show(platform);
    expect(await screen.findByText(pl.cycle.noForecast)).toBeTruthy();
    expect(screen.getAllByRole("heading")[0]?.textContent).toBe(
      pl.screens.cycle.title,
    );
    expect(screen.getByText("listopad 2026")).toBeTruthy();
    expect(screen.queryByText(pl.cycle.today)).toBeNull();
  });

  it("describes the forecast as an estimate and shows today's phase", async () => {
    const { platform } = await setup(false);
    await cycleOf(platform).savePeriod(period("a", "2026-11-09"));
    await saveForm(platform, "feminine");
    show(platform);
    expect(
      await screen.findByText(/^Następna miesiączka: około .*, szacunek/),
    ).toBeTruthy();
    expect(screen.getByText("Faza miesiączki (szacunek)")).toBeTruthy();
    expect(
      screen.getByText(
        "Możesz mieć mniej energii. Daj sobie więcej spokoju i odpoczynku.",
      ),
    ).toBeTruthy();
    expect(screen.getByText(pl.cycle.draft)).toBeTruthy();
    expect(screen.queryByText(pl.cycle.irregular)).toBeNull();
  });

  it("uses the neutral form without a profile", async () => {
    const { platform } = await setup(false);
    await cycleOf(platform).savePeriod(period("a", "2026-11-09"));
    show(platform);
    expect(
      await screen.findByText(
        "Może być mniej energii. Warto zostawić więcej spokoju i odpoczynku.",
      ),
    ).toBeTruthy();
  });

  it("says that the ranges are wider when the cycle is irregular", async () => {
    const { platform } = await setup(false);
    const cycle = cycleOf(platform);
    await cycle.savePeriod(period("a", "2026-05-01"));
    await cycle.savePeriod(period("b", "2026-05-25"));
    await cycle.savePeriod(period("c", "2026-07-10"));
    await cycle.savePeriod(period("d", "2026-08-05"));
    await cycle.savePeriod(period("e", "2026-10-20"));
    show(platform);
    expect(await screen.findByText(pl.cycle.irregular)).toBeTruthy();
  });

  it("shows the message of FR-CYC-15 with one touch, also without data", async () => {
    const { platform } = await setup(false);
    show(platform);
    const button = screen.getByRole("button", {
      name: pl.cycle.disclaimer.button,
    });
    expect(screen.queryByText(pl.onboarding.disclaimer.text)).toBeNull();
    expect(button.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText(pl.onboarding.disclaimer.text)).toBeTruthy();
    expect(pl.onboarding.disclaimer.text).toContain(
      "To nie jest metoda antykoncepcji ani narzędzie medyczne.",
    );
    fireEvent.click(button);
    expect(screen.queryByText(pl.onboarding.disclaimer.text)).toBeNull();
  });

  it("refreshes after a new entry", async () => {
    const { platform } = await setup(false);
    show(platform);
    await screen.findByText(pl.cycle.noForecast);
    await cycleOf(platform).savePeriod(period("a", "2026-11-09"));
    expect(await screen.findByText(/^Następna miesiączka: około/)).toBeTruthy();
    expect(screen.queryByText(pl.cycle.noForecast)).toBeNull();
  });

  it("refreshes after a change of the form", async () => {
    const { platform } = await setup(false);
    await cycleOf(platform).savePeriod(period("a", "2026-11-09"));
    show(platform);
    await screen.findByText(/^Może być mniej energii/);
    await saveForm(platform, "masculine");
    expect(await screen.findByText(/^Możesz mieć mniej energii/)).toBeTruthy();
  });

  it("does not fall over when the data cannot be loaded", async () => {
    const { platform } = await setup(false);
    vi.spyOn(cycleOf(platform), "periods").mockRejectedValue(new Error("x"));
    show(platform);
    expect(await screen.findByText(pl.cycle.failed)).toBeTruthy();
    expect(
      screen.getByRole("button", { name: pl.cycle.disclaimer.button }),
    ).toBeTruthy();
  });

  it("saves a period with one touch and refreshes the calendar and the forecast", async () => {
    const { platform } = await setup(false);
    show(platform);
    await screen.findByText(pl.cycle.noForecast);
    fireEvent.click(
      screen.getByRole("button", { name: pl.cycle.period.startToday }),
    );
    expect(await screen.findByText(/^Następna miesiączka: około/)).toBeTruthy();
    expect(
      screen.getByLabelText("11 listopada: miesiączka, dziś"),
    ).toBeTruthy();
    expect(
      await screen.findByRole("button", { name: pl.cycle.period.endToday }),
    ).toBeTruthy();
  });

  it("opens the panel of a touched day and closes it after a save", async () => {
    const { platform } = await setup(false);
    show(platform);
    await screen.findByText(pl.cycle.noForecast);
    fireEvent.click(screen.getByLabelText("3 listopada"));
    fireEvent.click(
      screen.getByRole("button", { name: pl.cycle.period.startOnDay }),
    );
    expect(
      await screen.findByLabelText("3 listopada: miesiączka"),
    ).toBeTruthy();
    expect(screen.queryByText(pl.cycle.period.startOnDay)).toBeNull();
  });

  it("keeps the screen when saving fails", async () => {
    const { platform } = await setup(false);
    vi.spyOn(cycleOf(platform), "savePeriod").mockRejectedValue(new Error("x"));
    show(platform);
    await screen.findByText(pl.cycle.noForecast);
    fireEvent.click(
      screen.getByRole("button", { name: pl.cycle.period.startToday }),
    );
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText("listopad 2026")).toBeTruthy();
  });

  it("shows the wellbeing form and refreshes after an entry saved elsewhere", async () => {
    const { platform } = await setup(false);
    show(platform);
    await screen.findByText(pl.cycle.wellbeing.privacy);
    expect(
      screen
        .getByRole("radio", { name: "Energia: 4 z 5" })
        .getAttribute("aria-checked"),
    ).toBe("false");
    await cycleOf(platform).saveWellbeing({
      date: "2026-11-11",
      energy: 4,
      mood: 2,
      tension: 1,
      tags: [],
    });
    await vi.waitFor(() => {
      expect(
        screen
          .getByRole("radio", { name: "Energia: 4 z 5" })
          .getAttribute("aria-checked"),
      ).toBe("true");
    });
  });

  describe("the card of the next days", () => {
    async function reliable() {
      const { platform } = await setup(false);
      await createCycleSettingsRepository(platform.database).save({
        unknown: false,
        lastPeriodStart: null,
        cycleLength: 28,
        periodLength: 5,
        seeded: true,
      });
      const cycle = cycleOf(platform);
      for (const [i, start] of [
        "2026-08-05",
        "2026-09-02",
        "2026-09-30",
        "2026-10-28",
      ].entries()) {
        await cycle.savePeriod(period(`p${String(i)}`, start));
      }
      return platform;
    }

    it("lists what may appear, locally and with the label", async () => {
      const platform = await reliable();
      const outbox = (await platform.database.list("sync-outbox")).length;
      show(platform);
      expect(await screen.findByText(pl.expectations.title)).toBeTruthy();
      expect(screen.getAllByText(pl.expectations.may).length).toBeGreaterThan(
        0,
      );
      expect(screen.getByText(pl.cycleDetail.informational)).toBeTruthy();
      fireEvent.click(
        screen.getByRole("button", { name: pl.expectations.doctor }),
      );
      expect(await platform.database.list("sync-outbox")).toHaveLength(outbox);
      expect(
        screen.getByRole("button", { name: pl.cycle.disclaimer.button }),
      ).toBeTruthy();
    });

    it("says it is too uncertain with a short history", async () => {
      const { platform } = await setup(false);
      await cycleOf(platform).savePeriod(period("a", "2026-11-09"));
      show(platform);
      expect(await screen.findByText(pl.expectations.unreliable)).toBeTruthy();
      expect(screen.queryByText(pl.expectations.may)).toBeNull();
    });

    it("has no card without a period or without the library", async () => {
      const { platform } = await setup(false);
      show(platform);
      await screen.findByText(pl.cycle.noForecast);
      expect(screen.queryByText(pl.expectations.title)).toBeNull();
      cleanup();
      const cycle = await reliable();
      vi.mocked(loadContent).mockReturnValue(null);
      try {
        show(cycle);
        await screen.findByText(/^Następna miesiączka: około/);
        expect(screen.queryByText(pl.expectations.title)).toBeNull();
      } finally {
        vi.mocked(loadContent).mockRestore();
      }
    });

    it("shows the patterns card only with enough finished cycles, locally", async () => {
      const { platform } = await setup(false);
      const cycle = cycleOf(platform);
      const starts = ["2026-07-08", "2026-08-05", "2026-09-02", "2026-09-30"];
      for (const [i, start] of [...starts, "2026-10-28"].entries()) {
        await cycle.savePeriod(period(`q${String(i)}`, start));
      }
      for (const start of starts) {
        const day = Date.parse(start) + 23 * 86_400_000;
        await cycle.saveWellbeing({
          date: new Date(day).toISOString().slice(0, 10),
          energy: 3,
          mood: 3,
          tension: 3,
          tags: ["cramps"],
        });
      }
      const outbox = (await platform.database.list("sync-outbox")).length;
      show(platform);
      expect(await screen.findByText(pl.patterns.title)).toBeTruthy();
      expect(
        screen.getByText("W 24. dniu cyklu najczęściej zapisujesz: skurcze"),
      ).toBeTruthy();
      expect(await platform.database.list("sync-outbox")).toHaveLength(outbox);
    });
  });
});
