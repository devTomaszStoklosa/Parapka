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

it("shows the code in two tiles of three digits, hidden from readers", () => {
  show("012345");
  const first = screen.getByText("012");
  const second = screen.getByText("345");
  for (const tile of [first, second]) {
    expect(tile.closest("[aria-hidden='true']")).not.toBeNull();
  }
  expect(first.compareDocumentPosition(second)).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING,
  );
});
