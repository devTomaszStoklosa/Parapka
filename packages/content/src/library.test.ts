/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";
import { KNOWN_FILES, formatError, loadLibrary } from "./library.js";

const files = import.meta.glob<unknown>(
  ["../../../content/**/*.json", "!../../../content/forbidden-phrases.json"],
  { eager: true, import: "default" },
);

describe("detailed files", () => {
  const detailed = KNOWN_FILES.filter((name) => name.includes("detailed"));
  const real = (): Record<string, unknown> => ({ ...files });
  const message = (input: Record<string, unknown>) => {
    const result = loadLibrary(input);
    return result.ok ? "" : result.errors.map(formatError).join("\n");
  };

  it("names six files after the topics", () => {
    expect(detailed).toContain("hint-templates-detailed-energy-low.json");
    expect(detailed).toHaveLength(6);
  });

  it("builds the detailedTemplates list from the files", () => {
    const result = loadLibrary(files);
    expect(result.ok && result.library.detailedTemplates.contentVersion).toBe(
      4,
    );
    const topics = new Set(
      result.ok
        ? result.library.detailedTemplates.entries.map((entry) => entry.topic)
        : [],
    );
    expect(topics).toContain("body_tenderness");
    expect(topics).toContain("cramps");
    expect(topics).toContain("energy_low");
  });

  it("reports a missing detailed file", () => {
    const input = Object.fromEntries(
      Object.entries(files).filter(([path]) => !path.endsWith("-sleep.json")),
    );
    expect(message(input)).toContain("content file is missing");
  });

  it("reports an unknown detailed file", () => {
    expect(
      message({ ...files, "content/hint-templates-detailed-x.json": {} }),
    ).toContain("unknown content file");
  });

  it("rejects an id used in the basic and a detailed file", () => {
    const input = real();
    const entry = (id: string, topic: string) => ({
      id,
      category: "relief",
      tier: "detailed",
      topic,
      review: "unreviewed",
      text: { feminine: "a", masculine: "b", neutral: "c" },
    });
    const key = (name: string) =>
      Object.keys(input).find((path) => path.endsWith(name)) as string;
    const basic = input[key("/hint-templates.json")] as {
      entries: { id: string }[];
    };
    input[key("-sleep.json")] = {
      contentVersion: 4,
      entries: [entry(basic.entries[0]?.id as string, "sleep")],
    };
    input[key("-cramps.json")] = {
      contentVersion: 7,
      entries: [entry("x", "cramps")],
    };
    input[key("-intimacy.json")] = {
      contentVersion: 4,
      entries: [entry("x", "intimacy")],
    };
    expect(message(input)).toContain("duplicate id");
    expect(message(input).match(/duplicate id/g)).toHaveLength(2);
  });

  it("takes the largest contentVersion", () => {
    const input = real();
    const path = Object.keys(input).find((p) => p.endsWith("-cramps.json"));
    input[path as string] = { contentVersion: 9, entries: [] };
    const result = loadLibrary(input);
    expect(result.ok && result.library.detailedTemplates.contentVersion).toBe(
      9,
    );
  });
});

describe("expectations file", () => {
  it("is required", () => {
    const input = Object.fromEntries(
      Object.entries(files).filter(
        ([path]) => !path.endsWith("-expectations.json"),
      ),
    );
    const result = loadLibrary(input);
    expect(
      result.ok ? "" : result.errors.map(formatError).join("\n"),
    ).toContain("symptom-expectations.json: content file is missing");
  });

  it("is loaded into the library", () => {
    const result = loadLibrary(files);
    expect(
      result.ok && result.library.expectations.entries.length,
    ).toBeGreaterThan(0);
  });
});

describe("content/ directory", () => {
  it("contains every known content file", () => {
    const names = Object.keys(files).map((path) => path.split("/").pop());
    expect(names.sort()).toEqual([...KNOWN_FILES].sort());
  });

  it("is valid", () => {
    const result = loadLibrary(files);
    expect(result.ok ? [] : result.errors.map(formatError)).toEqual([]);
  });
});
