// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { LabelledSwitch } from "./LabelledSwitch";
import { colors, contrastRatio, fonts, MIN_TOUCH_TARGET } from "./theme";

afterEach(cleanup);

function hex(color: string): string {
  const n = parseInt(color.slice(1), 16);
  return `rgb(${String(n >> 16)}, ${String((n >> 8) & 255)}, ${String(n & 255)})`;
}

it("keeps the whole row a touch target and toggles from the label", () => {
  const onChange = vi.fn();
  const { getByRole, getByText } = render(
    <LabelledSwitch
      label="Notify"
      hint="Daily"
      value={false}
      onChange={onChange}
    />,
  );
  expect(getByRole("switch", { name: "Notify" })).toBeTruthy();
  const row = getByText("Notify").parentElement?.parentElement as HTMLElement;
  expect(parseFloat(getComputedStyle(row).minHeight)).toBeGreaterThanOrEqual(
    MIN_TOUCH_TARGET,
  );
  const label = getByText("Notify").parentElement as HTMLElement;
  expect(parseFloat(getComputedStyle(label).minHeight)).toBeGreaterThanOrEqual(
    MIN_TOUCH_TARGET,
  );
  fireEvent.click(getByText("Notify"));
  expect(onChange).toHaveBeenCalledExactlyOnceWith(true);
  expect(getByText("Daily")).toBeTruthy();
});

it("renders an enabled switch without the hint", () => {
  const { getByRole } = render(
    <LabelledSwitch label="Notify" value onChange={() => {}} />,
  );
  expect(getByRole("switch", { name: "Notify" })).toBeTruthy();
});

it("keeps the track visible against the surfaces", () => {
  expect(contrastRatio(colors.border, colors.surface)).toBeGreaterThanOrEqual(
    3,
  );
  expect(
    contrastRatio(colors.border, colors.background),
  ).toBeGreaterThanOrEqual(3);
  expect(contrastRatio(colors.accent, colors.surface)).toBeGreaterThanOrEqual(
    3,
  );
});

it("draws a 52x32 track and a white thumb in both states", () => {
  const off = render(
    <LabelledSwitch label="Notify" value={false} onChange={() => {}} />,
  );
  let track = getComputedStyle(off.getByTestId("switch-track"));
  expect(track.width).toBe("52px");
  expect(track.height).toBe("32px");
  expect(track.backgroundColor).toBe(hex(colors.borderSubtle));
  expect(track.borderTopWidth).not.toBe("0px");
  let thumb = getComputedStyle(off.getByTestId("switch-thumb"));
  expect(thumb.backgroundColor).toBe(hex(colors.surface));
  expect(thumb.left).toBe("3px");
  expect(thumb.boxShadow).toContain("rgba(31, 26, 46, 0.25)");
  off.unmount();
  const on = render(
    <LabelledSwitch label="Notify" value onChange={() => {}} />,
  );
  track = getComputedStyle(on.getByTestId("switch-track"));
  expect(track.backgroundColor).toBe(hex(colors.accent));
  thumb = getComputedStyle(on.getByTestId("switch-thumb"));
  expect(thumb.backgroundColor).toBe(hex(colors.surface));
  expect(thumb.left).toBe("23px");
  expect(thumb.boxShadow).toContain("rgba(31, 26, 46, 0.25)");
});

it("shows a focus indicator only while the switch is focused", () => {
  const { getByRole, queryByTestId } = render(
    <LabelledSwitch label="Notify" value={false} onChange={() => {}} />,
  );
  expect(queryByTestId("switch-focus")).toBeNull();
  fireEvent.focus(getByRole("switch", { name: "Notify" }));
  expect(queryByTestId("switch-focus")).not.toBeNull();
  fireEvent.blur(getByRole("switch", { name: "Notify" }));
  expect(queryByTestId("switch-focus")).toBeNull();
});

it("puts the switch last in the row and mutes a 12 px hint", () => {
  const { getByRole, getByText } = render(
    <LabelledSwitch
      label="Notify"
      hint="Daily"
      value={false}
      onChange={() => {}}
    />,
  );
  const row = getByText("Notify").parentElement?.parentElement as HTMLElement;
  const control = getByRole("switch", { name: "Notify" }).parentElement;
  expect(row.lastElementChild?.contains(control)).toBe(true);
  const hint = getComputedStyle(getByText("Daily"));
  expect(hint.color).toBe(hex(colors.textMuted));
  expect(hint.fontSize).toBe("12px");
  const title = getComputedStyle(getByText("Notify"));
  expect(title.fontSize).toBe("15px");
  expect(title.fontFamily).toContain(fonts.bodyBold);
});

it("draws the icon in a 44 px tile without changing the switch name", () => {
  const { getByRole, getByTestId } = render(
    <LabelledSwitch
      label="Notify"
      hint="Daily"
      icon="pause"
      value={false}
      onChange={() => {}}
    />,
  );
  expect(getByRole("switch", { name: "Notify" })).toBeTruthy();
  const tile = getComputedStyle(getByTestId("switch-icon"));
  expect(tile.width).toBe("44px");
  expect(tile.height).toBe("44px");
  expect(tile.borderTopLeftRadius).toBe("14px");
  expect(tile.backgroundColor).toBe(hex(colors.background));
});
