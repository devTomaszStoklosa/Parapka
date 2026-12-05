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
import { BackupSettings } from "./BackupSettings";

const status = vi.fn();
vi.mock("./wiring", () => ({ wireBackup: () => ({ status }) }));
vi.mock("./BackupSetup", () => ({
  BackupSetup: (props: { onClose: () => void }) => (
    <button onClick={props.onClose}>setup</button>
  ),
}));

vi.mock("./BackupStatus", () => ({
  BackupStatus: (props: { onChanged: () => void }) => (
    <button onClick={props.onChanged}>status</button>
  ),
}));

vi.mock("./BackupRemove", () => ({
  BackupRemove: (props: { onChanged: () => void }) => (
    <button onClick={props.onChanged}>remove</button>
  ),
}));
vi.mock("./BackupRotate", () => ({
  BackupRotate: () => <p>rotate</p>,
}));
vi.mock("./LostPhone", () => ({ LostPhone: () => <p>lost</p> }));

useSodium();
afterEach(() => {
  cleanup();
  status.mockReset();
});

const texts = pl.backup;

async function open() {
  const { platform } = await setup(false);
  render(
    <PlatformProvider platform={platform}>
      <BackupSettings />
    </PlatformProvider>,
  );
}

it("offers to enable the backup and opens the setup in place of the button", async () => {
  status.mockResolvedValue({ enabled: false });
  await open();
  await screen.findByText(texts.intro);
  expect(screen.getByText(texts.title)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: texts.enable }));
  expect(screen.getByRole("button", { name: "setup" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: texts.enable })).toBeNull();
});

it("says the backup is on, shows its status and offers no enabling", async () => {
  status.mockResolvedValue({ enabled: true });
  await open();
  await screen.findByText(texts.enabled);
  expect(screen.getByRole("button", { name: "status" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: texts.enable })).toBeNull();
  expect(screen.queryByText(texts.intro)).toBeNull();
});

it("reads the status again after the setup closes", async () => {
  status.mockResolvedValueOnce({ enabled: false });
  await open();
  await screen.findByText(texts.intro);
  fireEvent.click(screen.getByRole("button", { name: texts.enable }));
  status.mockResolvedValueOnce({ enabled: true });
  fireEvent.click(screen.getByRole("button", { name: "setup" }));
  await screen.findByText(texts.enabled);
  expect(status).toHaveBeenCalledTimes(2);
});

it("reads the status again after the status changes", async () => {
  status.mockResolvedValue({ enabled: true });
  await open();
  fireEvent.click(await screen.findByRole("button", { name: "status" }));
  await waitFor(() => {
    expect(status).toHaveBeenCalledTimes(2);
  });
});

it("shows an error when the status cannot be read", async () => {
  status.mockRejectedValue(new Error("boom"));
  await open();
  await screen.findByText(texts.failed);
  await waitFor(() => {
    expect(screen.queryByText(texts.intro)).toBeNull();
  });
});

it("offers removal and the lost phone panel when the backup is on", async () => {
  status.mockResolvedValue({ enabled: true });
  await open();
  await screen.findByText("lost");
  expect(screen.getByRole("button", { name: "remove" })).toBeTruthy();
  expect(screen.getByText("rotate")).toBeTruthy();
});

it("reads the status again after the removal changes it", async () => {
  status.mockResolvedValue({ enabled: true });
  await open();
  fireEvent.click(await screen.findByRole("button", { name: "remove" }));
  await waitFor(() => {
    expect(status).toHaveBeenCalledTimes(2);
  });
});

it("offers only the lost phone panel when the backup is off", async () => {
  status.mockResolvedValue({ enabled: false });
  await open();
  await screen.findByText("lost");
  expect(screen.queryByRole("button", { name: "remove" })).toBeNull();
  expect(screen.queryByText("rotate")).toBeNull();
});

it("shows neither while loading or after a read error", async () => {
  status.mockReturnValue(new Promise(() => undefined));
  await open();
  expect(screen.queryByText("lost")).toBeNull();
  expect(screen.queryByRole("button", { name: "remove" })).toBeNull();
  cleanup();
  status.mockRejectedValue(new Error("boom"));
  await open();
  await screen.findByText(texts.failed);
  expect(screen.queryByText("lost")).toBeNull();
  expect(screen.queryByRole("button", { name: "remove" })).toBeNull();
});

it("ignores a status that arrives after unmount", async () => {
  let resolve: (value: { enabled: boolean }) => void = () => undefined;
  status.mockReturnValue(
    new Promise((r) => {
      resolve = r;
    }),
  );
  await open();
  cleanup();
  resolve({ enabled: true });
  await Promise.resolve();
  expect(status).toHaveBeenCalledTimes(1);
});
