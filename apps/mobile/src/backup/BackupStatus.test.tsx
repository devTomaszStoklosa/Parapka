// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { setup, useSodium } from "../chores/planner-test-support";
import { pl } from "../i18n/pl";
import { PlatformProvider } from "../platform/context";
import { STALE_AFTER_MS } from "./backup-service";
import { BackupStatus } from "./BackupStatus";
import type { BackupStatusData } from "./BackupStatus";

const backupNow = vi.fn();
vi.mock("./wiring", () => ({ wireBackup: () => ({ backupNow }) }));

useSodium();
afterEach(() => {
  cleanup();
  backupNow.mockReset();
});

const texts = pl.backup;
const NOW = 1_800_000_000_000;
const formatter = new Intl.DateTimeFormat("pl-PL", {
  dateStyle: "medium",
  timeStyle: "short",
});

async function open(overrides: Partial<BackupStatusData> = {}) {
  const { platform } = await setup(false);
  const onChanged = vi.fn();
  const status: BackupStatusData = {
    enabled: true,
    pendingDeletion: false,
    consent: true,
    counter: 1,
    lastSuccessAtMs: NOW - 1000,
    lastAttemptAtMs: NOW - 1000,
    lastFailure: null,
    ...overrides,
  } as BackupStatusData;
  render(
    <PlatformProvider platform={platform}>
      <BackupStatus status={status} nowMs={NOW} onChanged={onChanged} />
    </PlatformProvider>,
  );
  return onChanged;
}

const button = () => screen.getByRole("button", { name: texts.status.now });
const failures = Object.entries(texts.status.failure) as [
  keyof typeof texts.status.failure,
  string,
][];

it("shows the date of the last copy", async () => {
  await open({ lastSuccessAtMs: NOW - 1000 });
  const time = formatter.format(new Date(NOW - 1000));
  expect(
    screen.getByText(texts.status.last.replace("{time}", time)),
  ).toBeTruthy();
  expect(screen.queryByText(texts.status.stale)).toBeNull();
});

it("says that the first copy does not exist yet", async () => {
  await open({ lastSuccessAtMs: null });
  expect(screen.getByText(texts.status.never)).toBeTruthy();
  expect(screen.queryByText(texts.status.stale)).toBeNull();
});

it("warns about a stale copy from exactly seven days", async () => {
  await open({ lastSuccessAtMs: NOW - STALE_AFTER_MS + 1 });
  expect(screen.queryByText(texts.status.stale)).toBeNull();
  cleanup();
  await open({ lastSuccessAtMs: NOW - STALE_AFTER_MS });
  expect(screen.getByText(texts.status.stale)).toBeTruthy();
});

it.each(failures)(
  "shows the warning for the failure %s",
  async (reason, text) => {
    await open({ lastFailure: reason });
    expect(screen.getByText(text)).toBeTruthy();
  },
);

it("shows the stale and failure warnings together and the pending deletion", async () => {
  await open({
    lastSuccessAtMs: NOW - STALE_AFTER_MS,
    lastFailure: "offline",
    pendingDeletion: true,
  });
  expect(screen.getByText(texts.status.stale)).toBeTruthy();
  expect(screen.getByText(texts.status.failure.offline)).toBeTruthy();
  expect(screen.getByText(texts.status.pendingDeletion)).toBeTruthy();
});

it("disables the button while the copy is made, then confirms it", async () => {
  let resolve: (value: string) => void = () => undefined;
  backupNow.mockReturnValue(
    new Promise((r) => {
      resolve = r;
    }),
  );
  const onChanged = await open();
  fireEvent.click(button());
  const busy = screen.getByRole("button", { name: texts.status.working });
  expect(busy.hasAttribute("disabled")).toBe(true);
  expect(onChanged).not.toHaveBeenCalled();
  resolve("done");
  await screen.findByText(texts.status.nowDone);
  expect(onChanged).toHaveBeenCalledTimes(1);
  expect(button().hasAttribute("disabled")).toBe(false);
});

it("shows the reason when the copy fails", async () => {
  backupNow.mockResolvedValue("too-large");
  const onChanged = await open();
  fireEvent.click(button());
  await screen.findByText(texts.status.failure["too-large"]);
  expect(onChanged).toHaveBeenCalledTimes(1);
});

it("shows a general error when the copy throws", async () => {
  backupNow.mockRejectedValue(new Error("boom"));
  const onChanged = await open();
  fireEvent.click(button());
  await screen.findByText(texts.failed);
  expect(onChanged).toHaveBeenCalledTimes(1);
});
