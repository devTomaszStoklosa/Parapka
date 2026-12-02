// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { AppText } from "./AppText";
import { fonts } from "./theme";

afterEach(cleanup);

it("uses the heading font for the title variant", () => {
  const { getByText } = render(<AppText variant="title">Hello</AppText>);
  expect(getByText("Hello").style.fontFamily).toContain(fonts.heading);
});

it("uses the body font for the body variant", () => {
  const { getByText } = render(<AppText>Hello</AppText>);
  expect(getByText("Hello").style.fontFamily).toContain(fonts.body);
});

it.each([
  ["600", fonts.bodySemiBold],
  ["700", fonts.bodyBold],
  ["bold", fonts.bodyBold],
] as const)("maps font weight %s to its own body font", (weight, family) => {
  const { getByText } = render(
    <AppText style={{ fontWeight: weight }}>Hello</AppText>,
  );
  expect(getByText("Hello").style.fontFamily).toContain(family);
  expect(getByText("Hello").style.fontWeight).toBe("normal");
});

it("keeps the body font for normal weights", () => {
  const { getByText } = render(
    <AppText style={{ fontWeight: "400" }}>Hello</AppText>,
  );
  expect(getByText("Hello").style.fontFamily).toContain(fonts.body);
});

it("keeps the heading font whatever the weight", () => {
  const { getByText } = render(
    <AppText variant="title" style={{ fontWeight: "700" }}>
      Hello
    </AppText>,
  );
  expect(getByText("Hello").style.fontFamily).toContain(fonts.heading);
});
