// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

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
