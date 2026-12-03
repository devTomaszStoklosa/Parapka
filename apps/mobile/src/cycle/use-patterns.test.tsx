// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { cycleOf, setup, useSodium } from "./cycle-screen-test-support";
import { usePatterns } from "./use-patterns";

useSodium();
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// The clock of the support is 2026-11-11, noon.
const STARTS = [
  "2026-07-08",
  "2026-08-05",
  "2026-09-02",
  "2026-09-30",
  "2026-10-28",
];
const DAY = 24 * 60 * 60 * 1000;

const addDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);

async function periods(platform: Parameters<typeof cycleOf>[0], count: number) {
  for (const [index, startDate] of STARTS.slice(0, count).entries()) {
    await cycleOf(platform).savePeriod({
      id: `p${String(index)}`,
      startDate,
      endDate: null,
    });
  }
}

async function entries(
  platform: Parameters<typeof cycleOf>[0],
  from: number,
  to: number,
) {
  for (const start of STARTS.slice(from, to)) {
    for (let day = 24; day <= 27; day++) {
      await cycleOf(platform).saveWellbeing({
        date: addDays(start, day - 1),
        energy: 2,
        mood: 3,
        tension: 3,
        tags: ["breast_tenderness"],
      });
    }
  }
}

it("finds the pattern of four finished cycles", async () => {
  const { platform } = await setup(false);
  await periods(platform, 5);
  await entries(platform, 0, 4);
  const view = renderHook(() => usePatterns(platform));
  await waitFor(() => {
    expect(
      view.result.current.map(({ signal, fromDay, toDay }) => [
        signal,
        fromDay,
        toDay,
      ]),
    ).toContainEqual(["breast_tenderness", 24, 27]);
  });
});

it("shows nothing for two finished cycles", async () => {
  const { platform } = await setup(false);
  await periods(platform, 3);
  await entries(platform, 0, 2);
  const view = renderHook(() => usePatterns(platform));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(view.result.current).toEqual([]);
});

it("recomputes after a new entry", async () => {
  const { platform } = await setup(false);
  await periods(platform, 5);
  await entries(platform, 2, 4);
  const view = renderHook(() => usePatterns(platform));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(view.result.current).toEqual([]);
  await entries(platform, 0, 2);
  await waitFor(() => {
    expect(view.result.current.length).toBeGreaterThan(0);
  });
});

it("shows nothing when reading fails", async () => {
  const { platform } = await setup(false);
  vi.spyOn(cycleOf(platform), "personalData").mockRejectedValue(new Error("x"));
  const view = renderHook(() => usePatterns(platform));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(view.result.current).toEqual([]);
});
