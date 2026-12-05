// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { setup, useSodium } from "../chores/planner-test-support";
import { pl } from "../i18n/pl";
import { PlatformProvider } from "../platform/context";
import type { FoundBackup, LookupError } from "./restore-source";
import { RestoreLookup } from "./RestoreLookup";

const lookup = vi.fn();
vi.mock("./restore-wiring", () => ({ wireRestore: () => ({ lookup }) }));

useSodium();
afterEach(() => {
  cleanup();
  lookup.mockReset();
});

const texts = pl.backup.restore;
const found = {
  recoveryKey: new Uint8Array(32),
  snapshot: {},
  counter: 1,
  updatedAt: 2,
} as unknown as FoundBackup;

async function open() {
  const { platform } = await setup(false);
  const onFound = vi.fn();
  const onCancel = vi.fn();
  render(
    <PlatformProvider platform={platform}>
      <RestoreLookup onFound={onFound} onCancel={onCancel} />
    </PlatformProvider>,
  );
  return { onFound, onCancel };
}

const field = () => screen.getByLabelText(texts.keyLabel);
const type = (value: string) => {
  fireEvent.change(field(), { target: { value } });
};
const button = (name: string) => screen.getByRole("button", { name });
const searchButton = () => button(texts.search);
const submit = () => {
  fireEvent.click(searchButton());
};

it("disables the search while the field is empty", async () => {
  await open();
  expect(searchButton()).toHaveProperty("disabled", true);
  type("   ");
  expect(searchButton()).toHaveProperty("disabled", true);
  type("abc");
  expect(searchButton()).toHaveProperty("disabled", false);
});

it("disables the search while looking", async () => {
  lookup.mockReturnValue(new Promise(() => undefined));
  await open();
  type("abc");
  submit();
  expect(button(texts.searching)).toHaveProperty("disabled", true);
});

it("passes the typed text to lookup unchanged and reports the backup once", async () => {
  lookup.mockResolvedValue({ ok: true, backup: found });
  const { onFound } = await open();
  type(" ab-cd o1 ");
  submit();
  await vi.waitFor(() => {
    expect(onFound).toHaveBeenCalledTimes(1);
  });
  expect(lookup).toHaveBeenCalledWith(" ab-cd o1 ");
  expect(onFound).toHaveBeenCalledWith(found);
  expect(screen.queryByDisplayValue(" ab-cd o1 ")).toBeNull();
});

it.each<LookupError>([
  "invalid-key",
  "not-found",
  "offline",
  "damaged",
  "failed",
])("shows the %s error, keeps the text and reports nothing", async (error) => {
  lookup.mockResolvedValue({ ok: false, error });
  const { onFound } = await open();
  type("abc");
  submit();
  await screen.findByText(texts.errors[error]);
  expect(onFound).not.toHaveBeenCalled();
  expect(field()).toHaveProperty("value", "abc");
});

it("shows the failed error when the lookup rejects", async () => {
  lookup.mockRejectedValue(new Error("boom"));
  await open();
  type("abc");
  submit();
  await screen.findByText(texts.errors.failed);
});

it("clears the previous error on a new search", async () => {
  lookup.mockResolvedValueOnce({ ok: false, error: "offline" });
  await open();
  type("abc");
  submit();
  await screen.findByText(texts.errors.offline);
  lookup.mockReturnValue(new Promise(() => undefined));
  submit();
  expect(screen.queryByText(texts.errors.offline)).toBeNull();
});

it("cancels with the back button", async () => {
  const { onCancel } = await open();
  fireEvent.click(button(texts.back));
  expect(onCancel).toHaveBeenCalledTimes(1);
});
