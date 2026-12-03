import {
  checkExpectationText,
  checkHintText,
  checkPersonalStyle,
} from "./forbidden-detailed.js";
import {
  EXPECTATIONS_FILE,
  HINT_TEMPLATES_FILE,
  PHASES_FILE,
  detailedFileName,
  type ContentLibrary,
} from "./library.js";
import {
  DETAIL_TOPICS,
  GRAMMATICAL_FORMS,
  type DetailTopic,
  type FormTexts,
  type HintTemplate,
} from "./types.js";

export const MAX_HINT_LENGTH = 120;

export interface ForbiddenLists {
  /** Word stems banned in every library text. */
  medical: string[];
  /** Word stems banned in hint templates; phase descriptions must name phases. */
  revealing: string[];
  /** Word stems banned in hint templates. */
  sexual: string[];
  /** Messages removed from a text before the medical list is checked. */
  allowedMessages: string[];
  /** Word stems of body parts and symptoms; allowed only in the template of their topic. */
  topicTerms: Record<DetailTopic, string[]>;
  /** Stems of words of certainty, banned in detailed templates. */
  certainty: string[];
  /** Whole words of which every detailed text contains at least one. */
  hedges: string[];
  /** Fragments of a light note without pressure, required in every `intimacy` text. */
  noPressure: string[];
}

export type ViolationKind =
  | "medical"
  | "revealing"
  | "sexual"
  | "length"
  | "missing-form"
  | "topic-term"
  | "certainty"
  | "no-hedge"
  | "no-clause"
  | "personal-style"
  | "coverage";

export interface Violation {
  file: string;
  /** The `id` of a hint template or the `phase` of a phase description. */
  entry: string;
  form: string;
  kind: ViolationKind;
  /** The phrase found, or what is wrong with the text. */
  found: string;
}

const LIST_KEYS = [
  "medical",
  "revealing",
  "sexual",
  "allowedMessages",
  "certainty",
  "hedges",
  "noPressure",
] as const;

const asObject = (data: unknown): Record<string, unknown> =>
  typeof data === "object" && data !== null ? { ...data } : {};

function stringList(raw: Record<string, unknown>, key: string): string[] {
  const list = raw[key];
  if (!Array.isArray(list) || !list.every((item) => typeof item === "string"))
    throw new Error(`"${key}" must be a list of strings`);
  return list;
}

export function parseForbiddenLists(data: unknown): ForbiddenLists {
  const raw = asObject(data);
  const lists: Partial<ForbiddenLists> = {};
  for (const key of LIST_KEYS) lists[key] = stringList(raw, key);
  const terms = asObject(raw["topicTerms"]);
  lists.topicTerms = Object.fromEntries(
    DETAIL_TOPICS.map((topic) => [topic, stringList(terms, topic)]),
  ) as Record<DetailTopic, string[]>;
  return lists as ForbiddenLists;
}

const escapeRegExp = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** One word of a phrase: stems separated by "|" are alternatives. */
const wordPattern = (word: string): RegExp =>
  new RegExp(
    `(?<!\\p{L})(?:${word.toLowerCase().split("|").map(escapeRegExp).join("|")})`,
    "u",
  );

/**
 * Finds the entries of `stems` that match `text`, ignoring case. Every
 * space-separated word of an entry is a stem that must start a word in the
 * text, in any order, so inflections ("okresie", "dniach płodnych", "płodne
 * dni") are caught but accidental hits inside other words are not.
 */
export function findPhrases(text: string, stems: readonly string[]): string[] {
  const lower = text.toLowerCase();
  return stems.filter((stem) =>
    stem
      .split(/\s+/)
      .filter((word) => word !== "")
      .every((word) => wordPattern(word).test(lower)),
  );
}

export function removeAllowedMessages(
  text: string,
  allowed: readonly string[],
): string {
  let result = text.toLowerCase();
  for (const message of allowed)
    result = result.split(message.toLowerCase()).join(" ");
  return result;
}

interface Source {
  file: string;
  entry: string;
  text: FormTexts;
  /** Set for the `personalText` of a hint template: the plain `text` beside it. */
  plain?: FormTexts;
  /** Set for hint templates. */
  hint?: Pick<HintTemplate, "topic">;
  /** Set for symptom expectations. */
  expectation?: true;
}

function checkText(
  text: string,
  source: Source,
  lists: ForbiddenLists,
): Omit<Violation, "file" | "entry" | "form">[] {
  if (source.expectation) return checkExpectationText(text, lists);
  const found: Omit<Violation, "file" | "entry" | "form">[] = [];
  const add = (kind: ViolationKind, phrase: string) =>
    found.push({ kind, found: phrase });
  for (const phrase of findPhrases(
    removeAllowedMessages(text, lists.allowedMessages),
    lists.medical,
  ))
    add("medical", phrase);
  if (!source.hint) return found;
  if (text.length > MAX_HINT_LENGTH)
    add(
      "length",
      `${String(text.length)} characters, limit ${String(MAX_HINT_LENGTH)}`,
    );
  for (const phrase of findPhrases(text, lists.revealing))
    add("revealing", phrase);
  const { topic } = source.hint;
  if (topic !== "intimacy")
    for (const phrase of findPhrases(text, lists.sexual)) add("sexual", phrase);
  for (const hit of checkHintText(text, topic, lists)) found.push(hit);
  return found;
}

function checkSource(source: Source, lists: ForbiddenLists): Violation[] {
  const violations: Violation[] = [];
  for (const form of GRAMMATICAL_FORMS) {
    const text: unknown = source.text[form];
    const label = source.plain ? `personalText.${form}` : form;
    const base = { file: source.file, entry: source.entry, form: label };
    if (typeof text !== "string")
      violations.push({
        ...base,
        kind: "missing-form",
        found: "form is missing",
      });
    else {
      const hits = checkText(text, source, lists);
      if (source.plain)
        hits.push(...checkPersonalStyle(text, form, source.plain[form]));
      for (const hit of hits) violations.push({ ...base, ...hit });
    }
  }
  return violations;
}

/** Checks the whole library against the forbidden phrases, length and forms. */
export function checkLibrary(
  library: ContentLibrary,
  lists: ForbiddenLists,
): Violation[] {
  const hint = (file: string, entry: HintTemplate) => {
    const source = { file, entry: entry.id, hint: { topic: entry.topic } };
    return [
      ...checkSource({ ...source, text: entry.text }, lists),
      ...(entry.personalText
        ? checkSource(
            { ...source, text: entry.personalText, plain: entry.text },
            lists,
          )
        : []),
    ];
  };
  return [
    ...library.phases.entries.flatMap((entry) =>
      checkSource(
        { file: PHASES_FILE, entry: entry.phase, text: entry.text },
        lists,
      ),
    ),
    ...library.hintTemplates.entries.flatMap((entry) =>
      hint(HINT_TEMPLATES_FILE, entry),
    ),
    ...library.expectations.entries.flatMap((entry) =>
      checkSource(
        {
          file: EXPECTATIONS_FILE,
          entry: entry.id,
          text: entry.text,
          expectation: true,
        },
        lists,
      ),
    ),
    ...library.detailedTemplates.entries.flatMap((entry) =>
      hint(
        entry.topic ? detailedFileName(entry.topic) : HINT_TEMPLATES_FILE,
        entry,
      ),
    ),
  ];
}

export function formatViolation(violation: Violation): string {
  return `${violation.file}: ${violation.entry} (${violation.form}): ${violation.kind}: ${violation.found}`;
}
