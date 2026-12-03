// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { createCycleSettingsRepository } from "../data/cycle-settings";
import { loadContent } from "./content";
import { cycleOf, setup, useSodium } from "./cycle-screen-test-support";
import { useUpcomingDays } from "./use-upcoming-days";
import { wireCycleHints } from "./wiring";

useSodium();
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// The clock of the support is 2026-11-11, noon; 28-day cycles.
const STARTS = ["2026-08-05", "2026-09-02", "2026-09-30", "2026-10-28"];

async function ready() {
  const { platform } = await setup(false);
  await createCycleSettingsRepository(platform.database).save({
    unknown: false,
    lastPeriodStart: null,
    cycleLength: 28,
    periodLength: 5,
    seeded: true,
  });
  for (const [index, startDate] of STARTS.entries()) {
    await cycleOf(platform).savePeriod({
      id: `p${String(index)}`,
      startDate,
      endDate: null,
    });
  }
  return platform;
}

it("loads the list and again after the hormonal flag changes", async () => {
  const platform = await ready();
  const view = renderHook(() => useUpcomingDays(platform));
  expect(view.result.current).toBeNull();
  await waitFor(() => {
    expect(view.result.current?.status).toBe("list");
  });
  const { detail } = wireCycleHints(platform);
  await detail.setHormonal(true);
  await waitFor(() => {
    expect(view.result.current?.status).toBe("hormonal");
  });
  await detail.setHormonal(false);
  await waitFor(() => {
    expect(view.result.current?.status).toBe("list");
  });
});

it("reloads after a saved period and does not loop with a stable loader", async () => {
  const { platform } = await setup(false);
  const load = vi.fn(loadContent);
  const view = renderHook(() => useUpcomingDays(platform, load));
  await waitFor(() => {
    expect(view.result.current?.status).toBe("hidden");
  });
  await cycleOf(platform).savePeriod({
    id: "a",
    startDate: "2026-11-09",
    endDate: null,
  });
  await waitFor(() => {
    expect(view.result.current?.status).toBe("unreliable");
  });
  expect(load).toHaveBeenCalledTimes(1);
});

it("hides the card when reading fails", async () => {
  const { platform } = await setup(false);
  vi.spyOn(cycleOf(platform), "phaseOn").mockRejectedValue(new Error("x"));
  const view = renderHook(() => useUpcomingDays(platform));
  await waitFor(() => {
    expect(view.result.current?.status).toBe("hidden");
  });
});
