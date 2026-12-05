// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { AppState } from "react-native";
import { afterEach, expect, it, vi } from "vitest";

import { PlatformProvider, type Platform } from "../platform/context";
import { BackupRunner } from "./BackupRunner";
import { wireBackup } from "./wiring";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function setup(runIfDue: () => Promise<"skipped">) {
  const platform = {} as unknown as Platform;
  const spy = vi
    .spyOn(wireBackup(platform), "runIfDue")
    .mockImplementation(runIfDue);
  let listener: (state: string) => void = () => undefined;
  const remove = vi.fn();
  vi.spyOn(AppState, "addEventListener").mockImplementation((_type, cb) => {
    listener = cb as (state: string) => void;
    return { remove };
  });
  const view = render(
    <PlatformProvider platform={platform}>
      <BackupRunner />
    </PlatformProvider>,
  );
  return {
    spy,
    remove,
    view,
    emit: (state: string) => {
      listener(state);
    },
  };
}

it("runs on mount and when the app becomes active, not in the background", () => {
  const { spy, emit, view, remove } = setup(() => Promise.resolve("skipped"));
  expect(spy).toHaveBeenCalledTimes(1);
  emit("background");
  expect(spy).toHaveBeenCalledTimes(1);
  emit("active");
  expect(spy).toHaveBeenCalledTimes(2);
  view.unmount();
  expect(remove).toHaveBeenCalled();
});

it("drops a rejected run", async () => {
  const { spy } = setup(() => Promise.reject(new Error("disk")));
  await Promise.resolve();
  expect(spy).toHaveBeenCalledTimes(1);
});
