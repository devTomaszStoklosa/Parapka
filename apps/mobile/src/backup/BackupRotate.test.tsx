// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { pl } from "../i18n/pl";
import { BackupRotate } from "./BackupRotate";

vi.mock("./BackupSetup", () => ({
  BackupSetup: (props: { rotate?: boolean; onClose: () => void }) => (
    <button onClick={props.onClose}>
      {props.rotate ? "setup-rotate" : "setup"}
    </button>
  ),
}));

afterEach(cleanup);

const texts = pl.backup;
const click = (name: string) => {
  fireEvent.click(screen.getByRole("button", { name }));
};
const has = (name: string) => screen.queryByRole("button", { name }) !== null;

it("shows only the button at first", () => {
  render(<BackupRotate onChanged={vi.fn()} />);
  expect(has(texts.rotate.action)).toBe(true);
  expect(screen.queryByText(texts.rotate.lead)).toBeNull();
});

it("explains the change and offers start and cancel", () => {
  render(<BackupRotate onChanged={vi.fn()} />);
  click(texts.rotate.action);
  expect(screen.getByText(texts.rotate.lead)).toBeTruthy();
  expect(has(texts.rotate.start)).toBe(true);
  click(texts.cancel);
  expect(has(texts.rotate.action)).toBe(true);
  expect(screen.queryByText(texts.rotate.lead)).toBeNull();
});

it("opens the setup in rotate mode and reports the change once on close", () => {
  const onChanged = vi.fn();
  render(<BackupRotate onChanged={onChanged} />);
  click(texts.rotate.action);
  click(texts.rotate.start);
  expect(has(texts.rotate.start)).toBe(false);
  expect(onChanged).not.toHaveBeenCalled();
  click("setup-rotate");
  expect(onChanged).toHaveBeenCalledTimes(1);
  expect(has(texts.rotate.action)).toBe(true);
});
