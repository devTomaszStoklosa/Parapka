/// <reference types="vite/client" />
import { expect, it } from "vitest";

import { colors, contrastRatio } from "./theme";

it("computes known WCAG ratios", () => {
  expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
  expect(contrastRatio("#FFFFFF", "#FFFFFF")).toBeCloseTo(1, 5);
});

it.each([
  ["text", "background"],
  ["text", "surface"],
  ["textMuted", "background"],
  ["textMuted", "surface"],
  ["accent", "background"],
  ["accent", "surface"],
  ["danger", "background"],
  ["danger", "surface"],
  ["onAccent", "accent"],
  ["textMuted", "personBTint"],
  ["textMuted", "personATint"],
  ["onAccent", "personB"],
  ["personAText", "personATint"],
  ["personBText", "personBTint"],
  ["personBText", "surface"],
  ["onDark", "text"],
] as const)("%s on %s has contrast of at least 4.5:1", (fg, bg) => {
  expect(contrastRatio(colors[fg], colors[bg])).toBeGreaterThanOrEqual(4.5);
});

it("gives the control border at least 3:1 on the surface", () => {
  expect(contrastRatio(colors.border, colors.surface)).toBeGreaterThanOrEqual(
    3,
  );
});

const sources = import.meta.glob<string>("../**/*.{ts,tsx}", {
  query: "?raw",
  import: "default",
  eager: true,
});

it("scans the source files", () => {
  expect(Object.keys(sources).length).toBeGreaterThan(5);
});

it("never disables font scaling", () => {
  for (const [path, code] of Object.entries(sources)) {
    if (path.endsWith(".test.ts") || path.endsWith(".test.tsx")) continue;
    expect(code, path).not.toMatch(/allowFontScaling=\{\s*false\s*\}/);
  }
});

it("keeps Expo and Android-only imports out of shared modules", () => {
  for (const [path, code] of Object.entries(sources)) {
    if (/\.(test|android)\.tsx?$/.test(path)) continue;
    // Metro selects the platform suffix. Explicit imports bypass that choice.
    expect(code, path).not.toMatch(/from\s+["']expo(-|["'/])/);
    expect(code, path).not.toMatch(/from\s+["'][^"']+\.android(?:\.tsx?)?["']/);
  }
});

/** Whether the code sets a weight other than normal on a body font text. */
const fakesBodyBold = (code: string) =>
  code.includes("fonts.body,") &&
  /fontWeight:\s*["']?(?!normal\b|400\b)\w+/.test(code);

it("detects a body font with a weight", () => {
  expect(fakesBodyBold('{ fontFamily: fonts.body, fontWeight: "700" }')).toBe(
    true,
  );
  expect(fakesBodyBold('{ fontFamily: fonts.body, fontWeight: "400" }')).toBe(
    false,
  );
});

it("never combines the body font with a weight other than normal", () => {
  for (const [path, code] of Object.entries(sources)) {
    if (path.endsWith(".test.ts") || path.endsWith(".test.tsx")) continue;
    expect(fakesBodyBold(code), path).toBe(false);
  }
});
