// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { colors, contrastRatio, fonts } from "../ui/theme";
import { pl } from "../i18n/pl";
import { CheckinForm, RatingButton } from "./CheckinForm";

const f = pl.checkin.form;
const rate = (question: string, value: number) => {
  fireEvent.click(
    screen.getByRole("radio", { name: `${question}: ${String(value)} z 5` }),
  );
};
const save = () => screen.getByRole("button", { name: f.save });
const need = () => screen.getByLabelText<HTMLInputElement>(f.need);

afterEach(cleanup);

it("shows three scales of five radio buttons with accessible labels", () => {
  render(<CheckinForm initial={null} onSubmit={vi.fn()} />);
  expect(screen.getAllByRole("radio")).toHaveLength(15);
  for (const question of [f.mood, f.energy, f.closeness]) {
    expect(screen.getByRole("radiogroup", { name: question })).toBeTruthy();
    expect(
      screen.getByRole("radio", { name: `${question}: 4 z 5` }),
    ).toBeTruthy();
  }
  expect(screen.getByText(f.closeness)).toBeTruthy();
});

it("enables Save only after three ratings", () => {
  const onSubmit = vi.fn();
  render(<CheckinForm initial={null} onSubmit={onSubmit} />);
  expect(save().hasAttribute("disabled")).toBe(true);
  fireEvent.click(save());
  rate(f.mood, 4);
  rate(f.energy, 2);
  expect(save().hasAttribute("disabled")).toBe(true);
  rate(f.closeness, 5);
  expect(save().hasAttribute("disabled")).toBe(false);
  expect(
    screen
      .getByRole("radio", { name: `${f.closeness}: 5 z 5` })
      .getAttribute("aria-checked"),
  ).toBe("true");
  fireEvent.click(save());
  expect(onSubmit).toHaveBeenCalledWith({ mood: 4, energy: 2, closeness: 5 });
});

it("sends the need trimmed, and nothing when it is blank", () => {
  const onSubmit = vi.fn();
  render(<CheckinForm initial={null} onSubmit={onSubmit} />);
  rate(f.mood, 1);
  rate(f.energy, 1);
  rate(f.closeness, 1);
  fireEvent.change(need(), { target: { value: "  spokoju " } });
  fireEvent.click(save());
  expect(onSubmit).toHaveBeenLastCalledWith({
    mood: 1,
    energy: 1,
    closeness: 1,
    need: "spokoju",
  });
  fireEvent.change(need(), { target: { value: "   " } });
  fireEvent.click(save());
  expect(onSubmit).toHaveBeenLastCalledWith({
    mood: 1,
    energy: 1,
    closeness: 1,
  });
});

it("limits the need to 140 characters and counts them", () => {
  render(<CheckinForm initial={null} onSubmit={vi.fn()} />);
  expect(screen.getByText("0/140")).toBeTruthy();
  fireEvent.change(need(), { target: { value: "a".repeat(200) } });
  expect(need().value).toHaveLength(140);
  expect(screen.getByText("140/140")).toBeTruthy();
});

it("inserts the hints into the need", () => {
  render(<CheckinForm initial={null} onSubmit={vi.fn()} />);
  expect(screen.getByRole("group", { name: f.hintGroup })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: f.hints.self }));
  expect(need().value).toBe(f.hints.self);
  fireEvent.click(screen.getByRole("button", { name: f.hints.together }));
  expect(need().value).toBe(`${f.hints.self} ${f.hints.together}`);
  expect(screen.getByRole("button", { name: f.hints.help })).toBeTruthy();
});

it("starts from the current answers", () => {
  render(
    <CheckinForm
      initial={{ mood: 2, energy: 3, closeness: 4, need: "ciszy" }}
      onSubmit={vi.fn()}
    />,
  );
  expect(need().value).toBe("ciszy");
  expect(save().hasAttribute("disabled")).toBe(false);
  expect(
    screen
      .getByRole("radio", { name: `${f.energy}: 3 z 5` })
      .getAttribute("aria-checked"),
  ).toBe("true");
});

it("makes the chosen rating clearly different from the others", () => {
  render(<CheckinForm initial={null} onSubmit={vi.fn()} />);
  rate(f.mood, 4);
  const chosen = screen.getByRole("radio", { name: `${f.mood}: 4 z 5` });
  const other = screen.getByRole("radio", { name: `${f.mood}: 3 z 5` });
  expect(chosen.getAttribute("aria-checked")).toBe("true");
  expect(other.getAttribute("aria-checked")).toBe("false");
  expect(chosen.style.backgroundColor).not.toBe(other.style.backgroundColor);
  expect(chosen.style.borderWidth).not.toBe(other.style.borderWidth);
  expect(chosen.querySelector("div")?.style.fontFamily).toContain(
    fonts.bodyBold,
  );
  expect(contrastRatio(colors.accent, colors.background)).toBeGreaterThan(3);
  expect(contrastRatio(colors.onAccent, colors.accent)).toBeGreaterThan(4.5);
});

const options = (question: string) =>
  [1, 2, 3, 4, 5].map((value) =>
    screen.getByRole("radio", { name: `${question}: ${String(value)} z 5` }),
  );
/** The drawn part of an option: the pill itself, or the bar or circle inside. */
const drawing = (option: HTMLElement) =>
  option.firstElementChild?.tagName === "DIV" &&
  option.firstElementChild.firstElementChild === null &&
  option.textContent === ""
    ? (option.firstElementChild as HTMLElement)
    : option;

it("gives every option a 44 px target and marks only the chosen one", () => {
  render(<CheckinForm initial={null} onSubmit={vi.fn()} />);
  rate(f.energy, 1);
  rate(f.closeness, 1);
  for (const question of [f.mood, f.energy, f.closeness]) {
    for (const option of options(question)) {
      expect(parseFloat(option.style.minWidth)).toBeGreaterThanOrEqual(44);
      expect(parseFloat(option.style.minHeight)).toBeGreaterThanOrEqual(44);
    }
  }
  for (const question of [f.energy, f.closeness]) {
    const [first, second] = options(question);
    expect(first?.getAttribute("aria-checked")).toBe("true");
    expect(second?.getAttribute("aria-checked")).toBe("false");
  }
});

it("draws the unchosen options with a visible border and the chosen one filled", () => {
  render(<CheckinForm initial={null} onSubmit={vi.fn()} />);
  rate(f.mood, 2);
  rate(f.energy, 2);
  rate(f.closeness, 2);
  expect(contrastRatio(colors.border, colors.surface)).toBeGreaterThanOrEqual(
    3,
  );
  for (const question of [f.mood, f.energy, f.closeness]) {
    const [first, second] = options(question).map(drawing);
    const hex = (value: string) => value.toLowerCase();
    expect(first?.style.borderColor).not.toBe("");
    expect(hex(first?.style.backgroundColor ?? "")).not.toBe(
      hex(second?.style.backgroundColor ?? ""),
    );
    expect(first?.style.borderWidth).not.toBe(second?.style.borderWidth);
  }
  const unchosen = drawing(options(f.energy)[0] as HTMLElement);
  expect(unchosen.style.borderColor).toBe("rgb(140, 132, 160)");
});

it("shows a heart in the chosen closeness circle only", () => {
  render(<CheckinForm initial={null} onSubmit={vi.fn()} />);
  expect(document.querySelectorAll("svg")).toHaveLength(1);
  rate(f.closeness, 3);
  expect(document.querySelectorAll("svg")).toHaveLength(2);
});

it("fills the progress bar with the answered questions", () => {
  render(<CheckinForm initial={null} onSubmit={vi.fn()} />);
  const filled = () =>
    screen
      .getAllByTestId("checkin-progress-segment")
      .filter((segment) => segment.style.backgroundColor === "rgb(91, 75, 214)")
      .length;
  expect(screen.getAllByTestId("checkin-progress-segment")).toHaveLength(4);
  expect(
    screen
      .getAllByTestId("checkin-progress-segment")[0]
      ?.parentElement?.getAttribute("aria-hidden"),
  ).toBe("true");
  expect(filled()).toBe(0);
  rate(f.mood, 2);
  expect(filled()).toBe(1);
  rate(f.energy, 2);
  rate(f.closeness, 2);
  expect(filled()).toBe(3);
  fireEvent.change(need(), { target: { value: "ciszy" } });
  expect(filled()).toBe(4);
});

it("puts the lock icon on Save", () => {
  render(<CheckinForm initial={null} onSubmit={vi.fn()} />);
  expect(save().querySelector("svg")).not.toBeNull();
});

it("keeps the check-in options in their own style", () => {
  render(<CheckinForm initial={null} onSubmit={vi.fn()} />);
  rate(f.mood, 1);
  const mood = options(f.mood);
  expect(mood[0]?.style.borderRadius).toBe("999px");
  expect(mood[0]?.style.borderWidth).toBe("3px");
  expect(mood[1]?.style.borderWidth).toBe("1.5px");
  expect(mood[1]?.style.backgroundColor).toBe("rgb(255, 255, 255)");
  for (const question of [f.energy, f.closeness]) {
    const option = options(question)[0] as HTMLElement;
    expect(option.style.flex).toContain("1");
    expect(option.style.borderWidth).toBe("");
    expect(option.style.backgroundColor).toBe("");
  }
});

it.each([false, true])(
  "draws the plain and pill variants (checked %s)",
  (checked) => {
    const pick = vi.fn();
    render(
      <>
        <RatingButton label="plain" value={1} checked={checked} onPick={pick} />
        <RatingButton
          label="pill"
          value={2}
          pill
          checked={checked}
          onPick={pick}
        />
      </>,
    );
    const plain = screen.getByRole("radio", { name: "plain" });
    const pill = screen.getByRole("radio", { name: "pill" });
    expect(plain.style.borderRadius).toBe("");
    expect(plain.style.borderWidth).toBe(checked ? "3px" : "1px");
    expect(pill.style.borderRadius).toBe("999px");
    expect(pill.style.borderWidth).toBe(checked ? "3px" : "1.5px");
    expect(parseFloat(pill.style.minWidth)).toBeGreaterThanOrEqual(44);
    expect(parseFloat(pill.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(pill);
    expect(pick).toHaveBeenCalledWith(2);
  },
);
