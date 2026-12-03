// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { InformationalLabel } from "./InformationalLabel";

afterEach(cleanup);

it("always shows the label in the muted color of the theme", () => {
  render(<InformationalLabel />);
  const label = screen.getByText("Treści orientacyjne, nie porada medyczna");
  // #5F5873 is colors.textMuted
  expect(getComputedStyle(label).color).toBe("rgb(95, 88, 115)");
});
