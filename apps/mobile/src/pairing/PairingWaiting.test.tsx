// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { pl } from "../i18n/pl";
import { PairingWaiting, WAITING_POLL_MS } from "./PairingWaiting";
import { SafetyCodeEnded, SafetyCodePending } from "./safety-code";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

async function flush(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function setup(load: () => Promise<string>, reject = () => Promise.resolve()) {
  const handlers = { onReady: vi.fn(), onEnded: vi.fn(), onCancel: vi.fn() };
  const inviter = { reject: vi.fn(reject) };
  const view = render(
    <PairingWaiting load={load} inviter={inviter} {...handlers} />,
  );
  return { ...handlers, inviter, view };
}

it("reports a code that is there at once", async () => {
  const load = vi.fn(() => Promise.resolve("123456"));
  const s = setup(load);
  await flush();
  expect(screen.getByText(pl.pairing.waitingCode)).toBeTruthy();
  expect(s.onReady).toHaveBeenCalledWith("123456");
  await flush(WAITING_POLL_MS * 2);
  expect(load).toHaveBeenCalledTimes(1);
});

it("asks again every turn until there is a code", async () => {
  const load = vi
    .fn<() => Promise<string>>()
    .mockRejectedValueOnce(new SafetyCodePending())
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue("654321");
  const s = setup(load);
  await flush();
  expect(load).toHaveBeenCalledTimes(1);
  await flush(WAITING_POLL_MS - 1);
  expect(load).toHaveBeenCalledTimes(1);
  await flush(1);
  expect(load).toHaveBeenCalledTimes(2);
  expect(s.onReady).not.toHaveBeenCalled();
  await flush(WAITING_POLL_MS);
  expect(s.onReady).toHaveBeenCalledWith("654321");
});

it("reports why the exchange ended and stops", async () => {
  const load = vi.fn(() => Promise.reject(new SafetyCodeEnded("expired")));
  const s = setup(load);
  await flush(WAITING_POLL_MS * 2);
  expect(s.onEnded).toHaveBeenCalledWith("expired");
  expect(load).toHaveBeenCalledTimes(1);
});

it("stops asking when it is unmounted", async () => {
  const load = vi.fn(() => Promise.reject(new SafetyCodePending()));
  const s = setup(load);
  await flush();
  s.view.unmount();
  await flush(WAITING_POLL_MS * 3);
  expect(load).toHaveBeenCalledTimes(1);
});

it("ignores an answer that arrives after it is unmounted", async () => {
  let resolve: (code: string) => void = () => undefined;
  const load = () => new Promise<string>((r) => (resolve = r));
  const s = setup(load);
  await flush();
  s.view.unmount();
  resolve("111111");
  await flush();
  expect(s.onReady).not.toHaveBeenCalled();
});

it("ignores a failure that arrives after it is unmounted", async () => {
  let fail: (error: Error) => void = () => undefined;
  const load = vi.fn(
    () => new Promise<string>((_, r) => (fail = r as typeof fail)),
  );
  const s = setup(load);
  await flush();
  s.view.unmount();
  fail(new SafetyCodePending());
  await flush(WAITING_POLL_MS * 2);
  expect(load).toHaveBeenCalledTimes(1);
});

it("rejects the pair and reports the cancel", async () => {
  const s = setup(() => Promise.reject(new SafetyCodePending()));
  fireEvent.click(screen.getByRole("button", { name: pl.pairing.cancel }));
  await flush();
  expect(s.inviter.reject).toHaveBeenCalled();
  expect(s.onCancel).toHaveBeenCalled();
});

it("reports the cancel even when the reject fails", async () => {
  const s = setup(
    () => Promise.reject(new SafetyCodePending()),
    () => Promise.reject(new Error("db")),
  );
  fireEvent.click(screen.getByRole("button", { name: pl.pairing.cancel }));
  await flush();
  expect(s.onCancel).toHaveBeenCalled();
});
