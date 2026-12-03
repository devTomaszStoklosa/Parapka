import { expect, it } from "vitest";

import { loadContent } from "./content";

it("loads the library of the content directory", () => {
  const library = loadContent();
  expect(library?.hintTemplates.contentVersion).toBeGreaterThan(0);
  expect(library?.hintTemplates.entries.length).toBeGreaterThan(0);
});

it("loads the detailed files", () => {
  const entries = loadContent()?.detailedTemplates.entries ?? [];
  expect(entries.length).toBeGreaterThan(0);
  const topics = entries.map((entry) => entry.topic);
  expect(topics).toContain("body_tenderness");
  expect(topics).toContain("cramps");
  expect(topics).toContain("energy_low");
  expect(topics).toContain("sleep");
  expect(topics).toContain("mood_sensitivity");
  expect(topics).toContain("intimacy");
});

it("loads the symptom expectations", () => {
  const entries = loadContent()?.expectations.entries ?? [];
  expect(entries.map((entry) => entry.kind)).toEqual(
    expect.arrayContaining(["may", "helps", "doctor"]),
  );
});

it("gives null instead of throwing when the files are invalid", () => {
  expect(loadContent({})).toBeNull();
  expect(loadContent({ "phases.json": 1 })).toBeNull();
});
