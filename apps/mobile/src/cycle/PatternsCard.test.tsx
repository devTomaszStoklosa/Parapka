// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { pl } from "../i18n/pl";
import { PatternsView } from "./PatternsCard";

afterEach(cleanup);

const patterns = [
  {
    signal: "breast_tenderness",
    axis: "start",
    fromDay: 24,
    toDay: 27,
    cycles: 4,
    hits: 3,
  },
] as const;

it("shows the heading, the sentence and the local note", () => {
  render(<PatternsView patterns={patterns} />);
  expect(screen.getAllByRole("heading")[0]?.textContent).toBe("Twoje wzorce");
  expect(
    screen.getByText(
      "W dniach 24–27 cyklu najczęściej zapisujesz: tkliwe piersi",
    ),
  ).toBeTruthy();
  expect(screen.getByText(pl.patterns.note)).toBeTruthy();
});

it("has no prompt, no counter and no warning colour", () => {
  const { container } = render(<PatternsView patterns={patterns} />);
  const text = container.textContent.toLowerCase();
  for (const word of ["zapisz wpis", "pamiętaj", "uzupełnij", "zaległ"]) {
    expect(text).not.toContain(word);
  }
  expect(text).not.toMatch(/będziesz|na pewno/);
  expect(container.innerHTML.toLowerCase()).not.toContain("176, 0, 32");
  expect(container.innerHTML.toLowerCase()).not.toContain("#b00020");
});

it("renders nothing without patterns", () => {
  const { container } = render(<PatternsView patterns={[]} />);
  expect(container.innerHTML).toBe("");
});
