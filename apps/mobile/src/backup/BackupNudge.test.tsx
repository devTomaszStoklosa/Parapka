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
import { BackupNudge } from "./BackupNudge";
import { createNudgeStore } from "./nudge-store";

const status = vi.fn();
vi.mock("./wiring", () => ({ wireBackup: () => ({ status }) }));
vi.mock("./BackupSetup", () => ({
  BackupSetup: (props: { onClose: () => void }) => (
    <button onClick={props.onClose}>setup</button>
  ),
}));

useSodium();
afterEach(() => {
  cleanup();
  status.mockReset();
  vi.restoreAllMocks();
});

const texts = pl.backup.nudge;

async function open() {
  const { platform } = await setup(false);
  const view = (
    <PlatformProvider platform={platform}>
      <BackupNudge />
    </PlatformProvider>
  );
  const rendered = render(view);
  return { platform, rendered, view };
}

it("shows nothing while loading", async () => {
  status.mockReturnValue(new Promise(() => undefined));
  const { rendered } = await open();
  expect(rendered.container.textContent).toBe("");
});

it("shows nothing when the backup is on", async () => {
  status.mockResolvedValue({ enabled: true });
  const { platform, rendered } = await open();
  await waitFor(() => {
    expect(status).toHaveBeenCalled();
  });
  await createNudgeStore(platform.database).dismissed();
  expect(rendered.container.textContent).toBe("");
});

it("shows nothing when the status fails", async () => {
  status.mockRejectedValue(new Error("x"));
  const { rendered } = await open();
  await waitFor(() => {
    expect(status).toHaveBeenCalled();
  });
  expect(rendered.container.textContent).toBe("");
});

it("shows nothing when it was dismissed earlier", async () => {
  status.mockResolvedValue({ enabled: false });
  const { platform, view } = await open();
  await screen.findByText(texts.text);
  await createNudgeStore(platform.database).dismiss();
  cleanup();
  const again = render(view);
  await waitFor(() => {
    expect(status).toHaveBeenCalledTimes(2);
  });
  await createNudgeStore(platform.database).dismissed();
  expect(screen.queryByText(texts.text)).toBeNull();
  expect(again.container.textContent).toBe("");
});

it("offers the backup and remembers 'not now'", async () => {
  status.mockResolvedValue({ enabled: false });
  const { platform, view } = await open();
  await screen.findByText(texts.text);
  expect(screen.getByRole("button", { name: texts.enable })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: texts.later }));
  expect(screen.queryByText(texts.text)).toBeNull();
  await waitFor(async () => {
    expect(await createNudgeStore(platform.database).dismissed()).toBe(true);
  });
  cleanup();
  const again = render(view);
  await waitFor(() => {
    expect(status).toHaveBeenCalledTimes(2);
  });
  await createNudgeStore(platform.database).dismissed();
  expect(again.container.textContent).toBe("");
});

it("opens the setup in place and dismisses when it closes", async () => {
  status.mockResolvedValue({ enabled: false });
  const { platform } = await open();
  await screen.findByText(texts.text);
  fireEvent.click(screen.getByRole("button", { name: texts.enable }));
  expect(screen.queryByText(texts.text)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "setup" }));
  expect(screen.queryByRole("button", { name: "setup" })).toBeNull();
  await waitFor(async () => {
    expect(await createNudgeStore(platform.database).dismissed()).toBe(true);
  });
});

it("hides even when saving the dismissal fails", async () => {
  status.mockResolvedValue({ enabled: false });
  const { platform } = await open();
  await screen.findByText(texts.text);
  vi.spyOn(platform.database, "put").mockRejectedValue(new Error("x"));
  fireEvent.click(screen.getByRole("button", { name: texts.later }));
  expect(screen.queryByText(texts.text)).toBeNull();
});
