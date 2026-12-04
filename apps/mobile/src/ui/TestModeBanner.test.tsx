// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { pl } from "../i18n/pl";
import { TestModeBanner } from "./TestModeBanner";

afterEach(cleanup);

it("shows the test mode text as an alert without any button", () => {
  render(<TestModeBanner />);
  const banner = screen.getByTestId("test-mode-banner");
  expect(banner.getAttribute("role")).toBe("alert");
  expect(banner.textContent).toBe(pl.app.testMode);
  expect(screen.queryAllByRole("button")).toHaveLength(0);
});
