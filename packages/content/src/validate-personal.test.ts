import { describe, expect, it } from "vitest";
import {
  validateDetailedTemplateFile,
  validateHintTemplateFile,
} from "./validate.js";

const forms = (text: string) => ({
  feminine: text,
  masculine: text,
  neutral: text,
});

const entry = (extra: Record<string, unknown>) => ({
  id: "x",
  category: "relief",
  text: forms("a"),
  review: "unreviewed",
  ...extra,
});

const file = (item: unknown) => ({ contentVersion: 1, entries: [item] });

const messages = (result: { ok: boolean; errors?: { message: string }[] }) =>
  result.errors?.map((e) => e.message) ?? [];

describe("personalText validation", () => {
  it("accepts three forms in a detailed template", () => {
    const item = entry({
      tier: "detailed",
      topic: "cramps",
      personalText: forms("U niej zwykle może boleć."),
    });
    expect(
      validateDetailedTemplateFile("f.json", file(item), "cramps").ok,
    ).toBe(true);
  });

  it("rejects personalText in the basic file", () => {
    const result = validateHintTemplateFile(
      "f.json",
      file(entry({ personalText: forms("b") })),
    );
    expect(messages(result)).toEqual([
      `field "personalText" is not allowed in the basic file`,
    ]);
  });

  it("rejects personalText lacking a form or not an object", () => {
    const base = { tier: "detailed", topic: "cramps" };
    const missing = entry({
      ...base,
      personalText: { feminine: "a", masculine: "b" },
    });
    expect(
      messages(validateDetailedTemplateFile("f.json", file(missing), "cramps")),
    ).toEqual([`missing grammatical form "neutral" in "personalText"`]);
    const wrong = entry({ ...base, personalText: "x" });
    expect(
      messages(validateDetailedTemplateFile("f.json", file(wrong), "cramps")),
    ).toEqual([`field "personalText" must be an object`]);
    const blank = entry({
      ...base,
      personalText: { ...forms("a"), neutral: " " },
    });
    expect(
      messages(validateDetailedTemplateFile("f.json", file(blank), "cramps")),
    ).toEqual([
      `grammatical form "neutral" in "personalText" must be a non-empty string`,
    ]);
  });
});
