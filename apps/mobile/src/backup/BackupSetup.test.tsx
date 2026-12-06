// @vitest-environment jsdom
import { parseRecoveryKey } from "@parapka/crypto";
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
import { createMemoryFileShare } from "../platform/file-share";
import { BackupSetup } from "./BackupSetup";
import { keyGroups } from "./key-check";

const enable = vi.fn();
const rotate = vi.fn();
const status = vi.fn();
vi.mock("./wiring", () => ({ wireBackup: () => ({ enable, rotate, status }) }));

useSodium();
afterEach(() => {
  cleanup();
  enable.mockReset();
  rotate.mockReset();
  status.mockReset();
});

const texts = pl.backup;

async function open(
  options: { fileShareError?: Error; noShare?: boolean; rotate?: boolean } = {},
) {
  const { platform } = await setup(false);
  const fileShare = createMemoryFileShare(options.fileShareError);
  const onClose = vi.fn();
  render(
    <PlatformProvider
      platform={options.noShare ? platform : { ...platform, fileShare }}
    >
      <BackupSetup onClose={onClose} rotate={options.rotate} />
    </PlatformProvider>,
  );
  return { onClose, fileShare };
}

const click = (name: string) => {
  fireEvent.click(screen.getByRole("button", { name }));
};
const has = (name: string) => screen.queryByRole("button", { name }) !== null;
const keyText = () => screen.getByText(/^[0-9A-Z]{4}-/).textContent;
const toKey = () => {
  click(texts.consent.agree);
  return keyText();
};
const fields = () => screen.getAllByLabelText(/^Grupa \d+$/);
const answer = (text: string, lower = false) => {
  const groups = keyGroups(text);
  for (const field of fields()) {
    const number = Number(field.getAttribute("aria-label")?.split(" ")[1]);
    const group = groups[number - 1] ?? "";
    fireEvent.change(field, {
      target: { value: lower ? group.toLowerCase() : group },
    });
  }
};
const toConfirm = () => {
  const text = toKey();
  click(texts.key.saved);
  return text;
};

it("shows the four consent facts and enables nothing before the end", async () => {
  await open();
  for (const key of ["encrypted", "blind", "lost", "off"] as const) {
    expect(screen.getByText(texts.consent[key])).toBeTruthy();
  }
  expect(enable).not.toHaveBeenCalled();
});

it.each([
  ["consent", () => undefined],
  ["key", toKey],
  ["confirm", toConfirm],
])("closes without enabling on cancel in the %s step", async (_, go) => {
  const { onClose } = await open();
  go();
  if (has(texts.back)) click(texts.back);
  click(texts.cancel);
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(enable).not.toHaveBeenCalled();
});

it("enables with the key that was shown, typed in lower case", async () => {
  let given = new Uint8Array();
  enable.mockImplementation((bytes: Uint8Array) => {
    given = bytes.slice();
    return Promise.resolve("done");
  });
  await open();
  const text = toConfirm();
  answer(text, true);
  click(texts.confirm.submit);
  await screen.findByText(texts.done.text);
  expect(enable).toHaveBeenCalledTimes(1);
  expect(given).toEqual(parseRecoveryKey(await sodiumOf(), text));
  expect(screen.queryByText(text)).toBeNull();
});

async function sodiumOf() {
  return (await setup(false)).platform.sodium;
}

it("rejects a wrong answer and keeps the submit disabled while a field is empty", async () => {
  await open();
  toConfirm();
  expect(
    screen.getByRole("button", { name: texts.confirm.submit }),
  ).toHaveProperty("disabled", true);
  for (const field of fields()) {
    fireEvent.change(field, { target: { value: "ZZZZ" } });
  }
  click(texts.confirm.submit);
  expect(screen.getByText(texts.confirm.wrong)).toBeTruthy();
  expect(enable).not.toHaveBeenCalled();
});

it("goes back to the same key", async () => {
  await open();
  const text = toConfirm();
  click(texts.back);
  expect(keyText()).toBe(text);
});

it("shares the key as a file and as a text", async () => {
  const { fileShare } = await open();
  const text = toKey();
  click(texts.key.saveFile);
  click(texts.key.share);
  expect(fileShare.files).toEqual([
    { name: texts.key.fileName, mimeType: "text/plain", text: `${text}\n` },
  ]);
  expect(fileShare.texts).toEqual([text]);
});

it("shows an error when sharing fails", async () => {
  await open({ fileShareError: new Error("boom") });
  toKey();
  click(texts.key.share);
  await screen.findByText(texts.failed);
});

it("hides the share buttons without a file share", async () => {
  await open({ noShare: true });
  toKey();
  expect(has(texts.key.saveFile)).toBe(false);
  expect(has(texts.key.share)).toBe(false);
});

it.each([
  ["offline", () => Promise.resolve("offline")],
  ["a failure with the backup on", () => Promise.reject(new Error("boom"))],
])("says the backup is on but pending after %s", async (_, outcome) => {
  enable.mockImplementation(outcome);
  status.mockResolvedValue({ enabled: true });
  const { onClose } = await open();
  answer(toConfirm());
  click(texts.confirm.submit);
  await screen.findByText(texts.done.pending);
  click(texts.done.close);
  await waitFor(() => {
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

it("removes the key from the tree after closing", async () => {
  await open();
  const text = toKey();
  click(texts.cancel);
  expect(screen.queryByText(text)).toBeNull();
});

it("in rotate mode starts at the key and rotates with the key that was shown", async () => {
  let given = new Uint8Array();
  rotate.mockImplementation((bytes: Uint8Array) => {
    given = bytes.slice();
    return Promise.resolve("done");
  });
  await open({ rotate: true });
  expect(has(texts.consent.agree)).toBe(false);
  const text = keyText();
  click(texts.key.saved);
  answer(text);
  click(texts.rotate.submit);
  await screen.findByText(texts.rotate.doneText);
  expect(screen.getByText(texts.rotate.doneTitle)).toBeTruthy();
  expect(enable).not.toHaveBeenCalled();
  expect(given).toEqual(parseRecoveryKey(await sodiumOf(), text));
  expect(screen.queryByText(text)).toBeNull();
});

it.each([
  ["off", () => Promise.resolve({ enabled: false })],
  ["unreadable", () => Promise.reject(new Error("boom"))],
])("says the backup failed when a failure leaves it %s", async (_, state) => {
  enable.mockRejectedValue(new Error("boom"));
  status.mockImplementation(state);
  await open();
  answer(toConfirm());
  click(texts.confirm.submit);
  await screen.findByText(texts.failed);
  expect(screen.getByText(texts.failedTitle)).toBeTruthy();
  expect(screen.queryByText(texts.done.title)).toBeNull();
  expect(screen.queryByText(texts.done.pending)).toBeNull();
  expect(screen.getByText(texts.done.close)).toBeTruthy();
});

it.each([
  ["a refusal", () => Promise.resolve("offline")],
  ["a failure", () => Promise.reject(new Error("boom"))],
])("in rotate mode says the key is unchanged after %s", async (_, outcome) => {
  rotate.mockImplementation(outcome);
  await open({ rotate: true });
  const text = keyText();
  click(texts.key.saved);
  answer(text);
  click(texts.rotate.submit);
  await screen.findByText(texts.rotate.failed);
  expect(screen.getByText(texts.rotate.failedTitle)).toBeTruthy();
  expect(screen.queryByText(text)).toBeNull();
});
