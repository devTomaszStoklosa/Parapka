// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { pl } from "../i18n/pl";
import type { FoundBackup } from "./restore-source";
import { RestoreFlow } from "./RestoreFlow";

const finish = vi.fn();
vi.mock("./restore-wiring", () => ({ wireRestore: () => ({ finish }) }));
vi.mock("../platform/context", () => ({ usePlatform: () => ({}) }));
vi.mock("./RestoreLookup", () => ({
  RestoreLookup: (props: {
    onFound: (found: FoundBackup) => void;
    onCancel: () => void;
  }) => (
    <>
      <button
        onClick={() => {
          props.onFound(current);
        }}
      >
        lookup-found
      </button>
      <button onClick={props.onCancel}>lookup-cancel</button>
    </>
  ),
}));
vi.mock("../onboarding/PinSetup", () => ({
  PinSetup: (props: { onDone: () => void; onBack: () => void }) => (
    <>
      <button onClick={props.onDone}>pin-done</button>
      <button onClick={props.onBack}>pin-back</button>
    </>
  ),
}));

const texts = pl.backup.restore;
const profile = { name: "Ala" };
let current: FoundBackup;

function open() {
  current = {
    recoveryKey: new Uint8Array([1, 2, 3]),
    snapshot: {},
    counter: 1,
    updatedAt: Date.UTC(2026, 4, 1, 10, 30),
  } as unknown as FoundBackup;
  const props = { onDone: vi.fn(), onCancel: vi.fn() };
  render(<RestoreFlow {...props} />);
  return props;
}

const press = (name: string) => {
  fireEvent.click(screen.getByText(name));
};
const found = () => {
  open();
  press("lookup-found");
};

afterEach(() => {
  cleanup();
  finish.mockReset();
});

it("passes the cancel of the lookup on", () => {
  const props = open();
  press("lookup-cancel");
  expect(props.onCancel).toHaveBeenCalledTimes(1);
});

it("shows the backup date and goes back to the lookup, wiping the key", () => {
  found();
  const time = new Intl.DateTimeFormat("pl-PL", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(current.updatedAt);
  expect(screen.getByText(texts.found.replace("{time}", time))).toBeTruthy();
  expect(screen.getByText(texts.replaceNote)).toBeTruthy();
  expect(screen.getByText(texts.pinLead)).toBeTruthy();
  expect(screen.getByText(texts.setPin)).toBeTruthy();
  press(texts.back);
  expect(Array.from(current.recoveryKey)).toEqual([0, 0, 0]);
  expect(screen.getByText("lookup-found")).toBeTruthy();
});

it("restores without a PIN and shows the end screen", async () => {
  found();
  finish.mockResolvedValue({ profile, adopted: true });
  press(texts.skipPin);
  expect(screen.getByText(texts.working)).toBeTruthy();
  expect(finish).toHaveBeenCalledWith(current, "skipped");
  expect(await screen.findByText(texts.done.title)).toBeTruthy();
  expect(screen.getByText(texts.done.pair)).toBeTruthy();
  expect(screen.queryByText(texts.done.notAdopted)).toBeNull();
  expect(Array.from(current.recoveryKey)).toEqual([0, 0, 0]);
});

it("sets a PIN first, and its back returns to the choice", async () => {
  const props = open();
  press("lookup-found");
  press(texts.setPin);
  press("pin-back");
  expect(screen.getByText(texts.skipPin)).toBeTruthy();
  press(texts.setPin);
  finish.mockResolvedValue({ profile, adopted: false });
  press("pin-done");
  expect(finish).toHaveBeenCalledWith(current, "set");
  expect(await screen.findByText(texts.done.notAdopted)).toBeTruthy();
  press(texts.done.close);
  expect(props.onDone).toHaveBeenCalledWith(profile);
});

it("retries a failed restore with the same decision", async () => {
  found();
  finish.mockRejectedValueOnce(new Error("x"));
  press(texts.setPin);
  press("pin-done");
  expect(await screen.findByText(texts.finishFailed)).toBeTruthy();
  finish.mockResolvedValue({ profile, adopted: true });
  press(texts.retry);
  expect(await screen.findByText(texts.done.title)).toBeTruthy();
  expect(finish).toHaveBeenCalledTimes(2);
  expect(finish).toHaveBeenLastCalledWith(current, "set");
});
