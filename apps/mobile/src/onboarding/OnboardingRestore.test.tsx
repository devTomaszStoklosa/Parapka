// @vitest-environment jsdom
import type { Sodium } from "@parapka/crypto";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

import type { Profile } from "../data/profile";
import { createMemoryDatabase } from "../data/memory-database";
import { pl } from "../i18n/pl";
import { webSha256 } from "../platform/sha256";
import { PlatformProvider, type Platform } from "../platform/context";
import { createMemoryKeyStore } from "../platform/memory-key-store";
import { createWebSodium } from "../platform/web-sodium";
import { OnboardingFlow } from "./OnboardingFlow";

const restored = { name: "Ola" } as unknown as Profile;

vi.mock("../backup/RestoreFlow", () => ({
  RestoreFlow: (props: {
    onDone: (profile: Profile) => void;
    onCancel: () => void;
  }) => (
    <>
      <button
        onClick={() => {
          props.onDone(restored);
        }}
      >
        mock-done
      </button>
      <button onClick={props.onCancel}>mock-cancel</button>
    </>
  ),
}));

const o = pl.onboarding;
const r = pl.backup.restore;
let sodium: Sodium;

beforeAll(async () => {
  sodium = await createWebSodium();
});

afterEach(cleanup);

function setup() {
  const platform: Platform = {
    sodium,
    keyStore: createMemoryKeyStore(),
    clock: { nowMs: () => Date.UTC(2026, 10, 9, 12) },
    database: createMemoryDatabase(),
    sha256: webSha256,
    relayUrl: "unused",
    appUrl: "unused",
  };
  const onDone = vi.fn();
  render(
    <PlatformProvider platform={platform}>
      <OnboardingFlow onDone={onDone} />
    </PlatformProvider>,
  );
  return { onDone };
}

const press = (name: string) => {
  fireEvent.click(screen.getByRole("button", { name }));
};

it("offers the restore entry only on the first step", () => {
  setup();
  expect(screen.getByText(r.entryHint)).toBeTruthy();
  expect(screen.getByRole("button", { name: r.entry })).toBeTruthy();
  fireEvent.change(screen.getByLabelText(o.name.label), {
    target: { value: "Ola" },
  });
  press(o.next);
  expect(screen.queryByText(r.entryHint)).toBeNull();
  expect(screen.queryByRole("button", { name: r.entry })).toBeNull();
});

it("opens the restore flow and keeps the name after cancelling", () => {
  setup();
  fireEvent.change(screen.getByLabelText(o.name.label), {
    target: { value: "Ola" },
  });
  press(r.entry);
  expect(screen.getByText("mock-cancel")).toBeTruthy();
  expect(screen.queryByLabelText(o.name.label)).toBeNull();
  press("mock-cancel");
  const input = screen.getByLabelText<HTMLInputElement>(o.name.label);
  expect(input.value).toBe("Ola");
});

it("passes the restored profile to onDone once", () => {
  const { onDone } = setup();
  press(r.entry);
  press("mock-done");
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(onDone).toHaveBeenCalledWith(restored);
});
