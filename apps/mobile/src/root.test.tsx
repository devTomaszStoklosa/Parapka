// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

afterEach(cleanup);

vi.mock("expo", () => ({ registerRootComponent: vi.fn() }));
const useFonts = vi.hoisted(() => vi.fn(() => [false, null]));
vi.mock("expo-font", () => ({ useFonts }));
vi.mock("@expo-google-fonts/bricolage-grotesque/700Bold", () => ({
  BricolageGrotesque_700Bold: 1,
}));
vi.mock("@expo-google-fonts/plus-jakarta-sans/400Regular", () => ({
  PlusJakartaSans_400Regular: 2,
}));
vi.mock("@expo-google-fonts/plus-jakarta-sans/600SemiBold", () => ({
  PlusJakartaSans_600SemiBold: 3,
}));
vi.mock("@expo-google-fonts/plus-jakarta-sans/700Bold", () => ({
  PlusJakartaSans_700Bold: 4,
}));
vi.mock("./App", () => ({ App: () => <p>app content</p> }));

import { Root } from "../index";
import { fonts } from "./ui/theme";

it("shows the app while the fonts have not loaded yet", () => {
  render(<Root />);
  expect(screen.getByText("app content")).toBeTruthy();
});

it("registers the semibold and bold body fonts", () => {
  render(<Root />);
  expect(useFonts).toHaveBeenCalledWith(
    expect.objectContaining({
      [fonts.bodySemiBold]: 3,
      [fonts.bodyBold]: 4,
    }),
  );
});
