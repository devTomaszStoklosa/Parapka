// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { pl } from "../i18n/pl";
import { LostPhone } from "./LostPhone";

afterEach(cleanup);

const texts = pl.backup.lost;

it("opens with three paragraphs and closes again", () => {
  render(<LostPhone />);
  expect(screen.queryByText(texts.withKey)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: texts.action }));
  expect(screen.getByText(texts.title)).toBeTruthy();
  expect(screen.getByText(texts.withKey)).toBeTruthy();
  expect(screen.getByText(texts.noKey)).toBeTruthy();
  expect(screen.getByText(texts.partner)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: texts.close }));
  expect(screen.queryByText(texts.withKey)).toBeNull();
  expect(screen.getByRole("button", { name: texts.action })).toBeTruthy();
});
