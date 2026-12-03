// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { pl } from "../i18n/pl";
import { UpcomingDaysView } from "./UpcomingDaysCard";
import type { UpcomingDays } from "./upcoming-days";

afterEach(cleanup);

const list: UpcomingDays = {
  status: "list",
  groups: [
    {
      first: 0,
      last: 1,
      phase: "follicular",
      may: [
        { id: "a", text: "Tekst A", frequency: "often" },
        { id: "b", text: "Tekst B", frequency: "some" },
        { id: "c", text: "Tekst C", frequency: "rare" },
      ],
      helps: [{ id: "h", text: "Pomoc" }],
    },
    { first: 2, last: 3, phase: "luteal", may: [], helps: [] },
  ],
  doctor: [{ id: "d", text: "Do lekarza" }],
};

it("shows the groups, the chips, the label and the headings", () => {
  const { container } = render(<UpcomingDaysView model={list} />);
  expect(screen.getByText("Dziś i jutro")).toBeTruthy();
  expect(screen.getByText("Za 2 dni i za 3 dni")).toBeTruthy();
  for (const text of ["często", "u części osób", "rzadziej"]) {
    expect(screen.getByText(text)).toBeTruthy();
  }
  expect(screen.getByText("Pomoc")).toBeTruthy();
  expect(screen.getByText(pl.cycleDetail.informational)).toBeTruthy();
  expect(screen.getAllByRole("heading")[0]?.textContent).toBe("Najbliższe dni");
  expect(screen.queryByText("Do lekarza")).toBeNull();
  expect(container.innerHTML).not.toContain("%");
  // No warning colour (the danger red) anywhere in the card.
  expect(container.innerHTML.toLowerCase()).not.toContain("176, 0, 32");
  expect(container.innerHTML.toLowerCase()).not.toContain("#b00020");
});

it("folds the doctor section with a touch target of at least 44", () => {
  render(<UpcomingDaysView model={list} />);
  const button = screen.getByRole("button", { name: pl.expectations.doctor });
  expect(button.getAttribute("aria-expanded")).toBe("false");
  expect(Number.parseInt(button.style.minHeight)).toBeGreaterThanOrEqual(44);
  fireEvent.click(button);
  expect(button.getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByText("Do lekarza")).toBeTruthy();
  fireEvent.click(button);
  expect(screen.queryByText("Do lekarza")).toBeNull();
});

it("skips the doctor section without entries and labels a range", () => {
  render(
    <UpcomingDaysView
      model={{
        status: "list",
        groups: [{ first: 0, last: 2, phase: "luteal", may: [], helps: [] }],
        doctor: [],
      }}
    />,
  );
  expect(screen.getByText("Dziś – za 2 dni")).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});

it("shows one line without lists for the other states", () => {
  const { container, rerender } = render(
    <UpcomingDaysView model={{ status: "unreliable" }} />,
  );
  expect(screen.getByText(pl.expectations.unreliable)).toBeTruthy();
  expect(screen.queryByText(pl.cycleDetail.informational)).toBeNull();
  rerender(<UpcomingDaysView model={{ status: "hormonal" }} />);
  expect(screen.getByText(pl.expectations.hormonal)).toBeTruthy();
  rerender(<UpcomingDaysView model={{ status: "hidden" }} />);
  expect(container.innerHTML).toBe("");
  rerender(<UpcomingDaysView model={null} />);
  expect(container.innerHTML).toBe("");
});
