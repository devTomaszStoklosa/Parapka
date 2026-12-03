import { describe, expect, it } from "vitest";
import { checkDetailedCoverage } from "./forbidden-detailed.js";
import {
  checkLibrary,
  type ForbiddenLists,
  type ViolationKind,
} from "./forbidden.js";
import type { ContentLibrary } from "./library.js";
import type { DetailTopic, HintTemplate, SymptomExpectation } from "./types.js";

const lists: ForbiddenLists = {
  medical: ["diagnoz"],
  revealing: ["okres", "faz", "pms"],
  sexual: ["seks"],
  allowedMessages: [],
  topicTerms: {
    body_tenderness: ["piers"],
    cramps: ["brzuch"],
    energy_low: ["zmęcz"],
    sleep: ["zasn"],
    mood_sensitivity: ["drażliw"],
    intimacy: ["ochot"],
  },
  certainty: ["na pewno", "zawsze", "będzie"],
  hedges: ["może", "mogą"],
  noPressure: ["bez presji", "„nie” jest w porządku"],
};

const forms = (text: string) => ({
  feminine: text,
  masculine: text,
  neutral: text,
});

const template = (
  topic: DetailTopic,
  text: unknown,
  id = "d1",
): HintTemplate => ({
  id,
  category: "relief",
  tier: "detailed",
  topic,
  text: text as HintTemplate["text"],
  review: "unreviewed",
});

const library = (...detailed: HintTemplate[]): ContentLibrary => ({
  phases: { contentVersion: 1, entries: [] },
  hintTemplates: { contentVersion: 1, entries: [] },
  detailedTemplates: { contentVersion: 1, entries: detailed },
  engineRules: { contentVersion: 1, entries: [] },
  expectations: { contentVersion: 1, entries: [] },
});

const kinds = (...detailed: HintTemplate[]): ViolationKind[] =>
  checkLibrary(library(...detailed), lists).map((v) => v.kind);

describe("detailed templates", () => {
  it("accepts a clean text of its topic", () => {
    expect(kinds(template("cramps", forms("Brzuch może boleć.")))).toEqual([]);
  });

  it("flags a term of another topic but not of its own", () => {
    expect(kinds(template("cramps", forms("Piersi mogą boleć.")))).toEqual([
      "topic-term",
      "topic-term",
      "topic-term",
    ]);
    expect(kinds(template("cramps", forms("Brzuch może boleć.")))).toEqual([]);
  });

  it("flags sexual words outside intimacy only", () => {
    expect(kinds(template("sleep", forms("Seks może poczekać.")))).toEqual([
      "sexual",
      "sexual",
      "sexual",
    ]);
    const ok = forms("Seks może być miły, bez presji.");
    expect(kinds(template("intimacy", ok))).toEqual([]);
  });

  it("requires the note without pressure in every form of intimacy", () => {
    const text = { ...forms("Może bez presji."), neutral: "Może wieczór." };
    const found = checkLibrary(library(template("intimacy", text)), lists);
    expect(found).toEqual([
      expect.objectContaining({
        form: "neutral",
        kind: "no-clause",
        file: "hint-templates-detailed-intimacy.json",
      }),
    ]);
    const quoted = forms("Może być miło, „Nie” jest w porządku.");
    expect(kinds(template("intimacy", quoted))).toEqual([]);
  });

  it("flags certainty words, except inside the note without pressure", () => {
    expect(kinds(template("sleep", forms("Może zawsze tak.")))).toEqual([
      "certainty",
      "certainty",
      "certainty",
    ]);
    const note = forms("Może będzie, bez presji.");
    expect(kinds(template("intimacy", note))).toEqual([
      "certainty",
      "certainty",
      "certainty",
    ]);
    const hidden = {
      ...lists,
      noPressure: ["na pewno bez presji"],
    };
    const text = template("intimacy", forms("Może na pewno bez presji."));
    expect(checkLibrary(library(text), hidden)).toEqual([]);
  });

  it("requires a whole-word hedge: możesz is not może", () => {
    expect(kinds(template("sleep", forms("Możesz odpocząć.")))).toEqual([
      "no-hedge",
      "no-hedge",
      "no-hedge",
    ]);
    expect(kinds(template("sleep", forms("Mogą być sny.")))).toEqual([]);
  });

  it("keeps the shared rules", () => {
    expect(kinds(template("sleep", forms("Może okres.")))).toContain(
      "revealing",
    );
    expect(kinds(template("sleep", forms("Może faza.")))).toContain(
      "revealing",
    );
    expect(kinds(template("sleep", forms("Może PMS.")))).toContain("revealing");
    expect(kinds(template("sleep", forms("Może diagnoza.")))).toContain(
      "medical",
    );
    expect(
      kinds(template("sleep", forms(`Może ${"a".repeat(120)}`))),
    ).toContain("length");
    expect(
      kinds(template("sleep", { feminine: "Może.", masculine: "Może." })),
    ).toEqual(["missing-form"]);
  });
});

describe("checkDetailedCoverage", () => {
  const many = (count: number, text: unknown = forms("Może.")) =>
    Array.from({ length: count }, (_, i) =>
      template("sleep", text, `s${String(i)}`),
    );

  it("flags a topic with too few templates", () => {
    const found = checkDetailedCoverage(library(...many(7)), ["sleep"], 8);
    expect(found).toEqual([
      expect.objectContaining({
        kind: "coverage",
        found: "7 templates, minimum 8",
      }),
    ]);
  });

  it("accepts enough complete templates", () => {
    expect(checkDetailedCoverage(library(...many(8)), ["sleep"], 8)).toEqual(
      [],
    );
  });

  it("flags a template without a form", () => {
    const broken = many(8, { feminine: "a", masculine: "b" });
    const found = checkDetailedCoverage(library(...broken), ["sleep"], 8);
    expect(found).toHaveLength(8);
    expect(found[0]).toMatchObject({ form: "neutral", kind: "coverage" });
  });
});

describe("symptom expectations", () => {
  const expectation = (text: string): SymptomExpectation => ({
    id: "e1",
    phase: "menstruation",
    kind: "may",
    frequency: "often",
    text: forms(text),
    review: "unreviewed",
  });
  const found = (text: unknown) =>
    checkLibrary(
      {
        ...library(),
        expectations: {
          contentVersion: 1,
          entries: [{ ...expectation("x"), text: text as never }],
        },
      },
      lists,
    );

  it("does not apply the revealing list", () => {
    expect(found(forms("Okres: w tej fazie może boleć."))).toEqual([]);
  });

  it("flags medical, sexual and certainty words", () => {
    const kinds = found(forms("Diagnoza: seks zawsze boli.")).map(
      (v) => v.kind,
    );
    expect(kinds.filter((k) => k === "medical")).toHaveLength(3);
    expect(kinds.filter((k) => k === "sexual")).toHaveLength(3);
    expect(kinds.filter((k) => k === "certainty")).toHaveLength(3);
  });

  it("flags a long text and a missing form", () => {
    expect(found(forms("a".repeat(121))).map((v) => v.kind)).toEqual([
      "length",
      "length",
      "length",
    ]);
    expect(found({ feminine: "a", masculine: "b" })).toEqual([
      expect.objectContaining({
        file: "symptom-expectations.json",
        entry: "e1",
        form: "neutral",
        kind: "missing-form",
      }),
    ]);
  });
});
