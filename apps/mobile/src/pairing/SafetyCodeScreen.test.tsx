// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { t } from "../i18n";
import { colors } from "../ui/theme";
import { SafetyCodeScreen } from "./SafetyCodeScreen";

afterEach(cleanup);

const inviter = {
  confirm: vi.fn(() => Promise.resolve()),
  reject: vi.fn(() => Promise.resolve()),
};

function show(code: string) {
  render(
    <SafetyCodeScreen
      code={code}
      inviter={inviter}
      onConfirmed={vi.fn()}
      onRejected={vi.fn()}
    />,
  );
}

it("names the whole code digit by digit, starting with a zero", () => {
  show("012345");
  expect(screen.getByLabelText("0 1 2 3 4 5")).toBeTruthy();
});

it("shows one tile per digit in two groups of three, hidden from readers", () => {
  show("012345");
  const tiles = ["0", "1", "2", "3", "4", "5"].map((d) => screen.getByText(d));
  for (const tile of tiles) {
    expect(tile.closest("[aria-hidden='true']")).not.toBeNull();
  }
  expect(tiles.map((tile) => tile.textContent).join("")).toBe("012345");
  const image = screen.getByRole("img", { name: "0 1 2 3 4 5" });
  expect(image.contains(tiles[0] ?? null)).toBe(true);
  expect(image.contains(tiles[5] ?? null)).toBe(true);
  expect(screen.queryByText("012345")).toBeNull();

  const first = screen.getByTestId("safety-code-group-1");
  const second = screen.getByTestId("safety-code-group-2");
  expect(first.textContent).toBe("012");
  expect(second.textContent).toBe("345");
  expect(first.contains(screen.getByTestId("safety-code-separator"))).toBe(
    false,
  );
  expect(second.contains(screen.getByTestId("safety-code-separator"))).toBe(
    true,
  );
});

function colorOf(element: HTMLElement) {
  const probe = document.createElement("div");
  probe.style.backgroundColor = colors.border;
  const expected = probe.style.backgroundColor;
  return { actual: element.style.backgroundColor, expected };
}

it("draws the separator in the border colour", () => {
  show("012345");
  const { actual, expected } = colorOf(
    screen.getByTestId("safety-code-separator"),
  );
  expect(actual).toBe(expected);
  expect(actual).not.toBe("");
});

it("keeps the same-code button primary and the different button secondary", () => {
  show("012345");
  const same = screen.getByRole("button", { name: t("pairing.safety.same") });
  const different = screen.getByRole("button", {
    name: t("pairing.safety.different"),
  });
  expect(same.style.backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
  expect(different.style.backgroundColor).toBe("rgba(0, 0, 0, 0)");
});
