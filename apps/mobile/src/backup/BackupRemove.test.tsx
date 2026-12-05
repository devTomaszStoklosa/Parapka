// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { setup, useSodium } from "../chores/planner-test-support";
import { pl } from "../i18n/pl";
import { PlatformProvider } from "../platform/context";
import { BackupRemove } from "./BackupRemove";

const disable = vi.fn();
vi.mock("./wiring", () => ({ wireBackup: () => ({ disable }) }));

useSodium();
afterEach(() => {
  cleanup();
  disable.mockReset();
});

const texts = pl.backup.remove;

async function open() {
  const onChanged = vi.fn();
  const { platform } = await setup(false);
  render(
    <PlatformProvider platform={platform}>
      <BackupRemove onChanged={onChanged} />
    </PlatformProvider>,
  );
  return onChanged;
}

async function confirm() {
  const onChanged = await open();
  fireEvent.click(screen.getByRole("button", { name: texts.action }));
  return onChanged;
}

function submit() {
  fireEvent.click(screen.getByRole("button", { name: texts.confirmAction }));
}

it("shows only the button at first and asks for confirmation on press", async () => {
  await open();
  expect(screen.queryByText(texts.confirm)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: texts.action }));
  expect(screen.getByText(texts.confirm)).toBeTruthy();
  expect(
    screen.getByRole("button", { name: texts.confirmAction }),
  ).toBeTruthy();
  expect(screen.getByRole("button", { name: pl.backup.cancel })).toBeTruthy();
  expect(disable).not.toHaveBeenCalled();
});

it("goes back to the button on cancel", async () => {
  await confirm();
  fireEvent.click(screen.getByRole("button", { name: pl.backup.cancel }));
  expect(screen.queryByText(texts.confirm)).toBeNull();
  expect(screen.getByRole("button", { name: texts.action })).toBeTruthy();
});

it("disables the buttons while working and reports a done removal once", async () => {
  let resolve: (value: string) => void = () => undefined;
  disable.mockReturnValue(
    new Promise((r) => {
      resolve = r;
    }),
  );
  const onChanged = await confirm();
  submit();
  const working = screen.getByRole("button", { name: texts.working });
  expect((working as HTMLButtonElement).disabled).toBe(true);
  const cancel = screen.getByRole("button", { name: pl.backup.cancel });
  expect((cancel as HTMLButtonElement).disabled).toBe(true);
  resolve("done");
  await waitFor(() => {
    expect(onChanged).toHaveBeenCalledTimes(1);
  });
});

it.each([
  ["offline", texts.offline],
  ["failed", texts.failed],
])(
  "shows the %s error and keeps the confirmation open",
  async (result, text) => {
    disable.mockResolvedValue(result);
    const onChanged = await confirm();
    submit();
    await screen.findByText(text);
    expect(onChanged).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: texts.confirmAction }),
    ).toBeTruthy();
  },
);

it("shows a failure when the removal throws and clears it on a retry", async () => {
  disable.mockRejectedValueOnce(new Error("boom"));
  const onChanged = await confirm();
  submit();
  await screen.findByText(texts.failed);
  disable.mockResolvedValueOnce("done");
  submit();
  await waitFor(() => {
    expect(onChanged).toHaveBeenCalledTimes(1);
  });
  expect(screen.queryByText(texts.failed)).toBeNull();
});
