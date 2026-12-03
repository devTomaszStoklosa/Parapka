/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";
import { loadLibrary } from "./library.js";
import { PHASES } from "./types.js";

const files = import.meta.glob<unknown>(
  ["../../../content/**/*.json", "!../../../content/forbidden-phrases.json"],
  { eager: true, import: "default" },
);

const result = loadLibrary(files);
if (!result.ok) throw new Error("the content library does not load");
const { entries } = result.library.expectations;

describe("symptom expectations", () => {
  it.each(PHASES)("covers the phase %s", (phase) => {
    const of = (kind: string) =>
      entries.filter((e) => e.phase === phase && e.kind === kind);
    expect(of("may").length).toBeGreaterThanOrEqual(3);
    expect(
      of("may").some((e) => e.frequency === "often" || e.frequency === "some"),
    ).toBe(true);
    expect(of("helps").length).toBeGreaterThanOrEqual(1);
  });

  it("has at least three doctor entries for any phase", () => {
    const doctor = entries.filter((e) => e.kind === "doctor");
    expect(doctor.length).toBeGreaterThanOrEqual(3);
    expect(doctor.every((e) => e.phase === "any")).toBe(true);
  });

  it("leaves every entry unreviewed with a unique id", () => {
    expect(entries.every((e) => e.review === "unreviewed")).toBe(true);
    expect(new Set(entries.map((e) => e.id)).size).toBe(entries.length);
  });
});
