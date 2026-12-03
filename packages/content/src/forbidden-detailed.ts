import {
  MAX_HINT_LENGTH,
  findPhrases,
  removeAllowedMessages,
  type ForbiddenLists,
  type Violation,
  type ViolationKind,
} from "./forbidden.js";
import { detailedFileName, type ContentLibrary } from "./library.js";
import {
  DETAIL_TOPICS,
  GRAMMATICAL_FORMS,
  type DetailTopic,
  type GrammaticalForm,
} from "./types.js";

interface Hit {
  kind: ViolationKind;
  found: string;
}

const escapeRegExp = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Whole-word match: "możesz" is not the hedge "może". */
const hasWord = (text: string, word: string): boolean =>
  new RegExp(
    `(?<!\\p{L})${escapeRegExp(word.toLowerCase())}(?!\\p{L})`,
    "u",
  ).test(text);

/**
 * Checks of one text of a hint template that depend on its topic. A template
 * without a topic is a basic one: it may use no topic term at all.
 */
export function checkHintText(
  text: string,
  topic: DetailTopic | undefined,
  lists: ForbiddenLists,
): Hit[] {
  const hits: Hit[] = [];
  for (const other of DETAIL_TOPICS)
    if (other !== topic)
      for (const phrase of findPhrases(text, lists.topicTerms[other]))
        hits.push({ kind: "topic-term", found: phrase });
  if (!topic) return hits;

  const lower = text.toLowerCase();
  for (const phrase of findPhrases(
    removeAllowedMessages(text, lists.noPressure),
    lists.certainty,
  ))
    hits.push({ kind: "certainty", found: phrase });
  if (!lists.hedges.some((word) => hasWord(lower, word)))
    hits.push({ kind: "no-hedge", found: "no hedge word" });
  if (
    topic === "intimacy" &&
    !lists.noPressure.some((clause) => lower.includes(clause.toLowerCase()))
  )
    hits.push({ kind: "no-clause", found: "no note without pressure" });
  return hits;
}

/**
 * Checks one text of a symptom expectation: medical phrases, sexual words,
 * certainty and length. The `revealing` list does not apply, because the
 * descriptions speak about phases and menstruation.
 */
export function checkExpectationText(
  text: string,
  lists: ForbiddenLists,
): Hit[] {
  const hits: Hit[] = [];
  const add = (kind: ViolationKind, phrases: string[]): void => {
    for (const found of phrases) hits.push({ kind, found });
  };
  add(
    "medical",
    findPhrases(
      removeAllowedMessages(text, lists.allowedMessages),
      lists.medical,
    ),
  );
  add("sexual", findPhrases(text, lists.sexual));
  add("certainty", findPhrases(text, lists.certainty));
  if (text.length > MAX_HINT_LENGTH)
    add("length", [
      `${String(text.length)} characters, limit ${String(MAX_HINT_LENGTH)}`,
    ]);
  return hits;
}

/** Reports topics with fewer than `minimum` templates and templates lacking a form. */
export function checkDetailedCoverage(
  library: ContentLibrary,
  topics: readonly DetailTopic[],
  minimum: number,
): Violation[] {
  const violations: Violation[] = [];
  for (const topic of topics) {
    const file = detailedFileName(topic);
    const entries = library.detailedTemplates.entries.filter(
      (entry) => entry.topic === topic,
    );
    if (entries.length < minimum)
      violations.push({
        file,
        entry: "",
        form: "",
        kind: "coverage",
        found: `${String(entries.length)} templates, minimum ${String(minimum)}`,
      });
    for (const entry of entries)
      for (const form of GRAMMATICAL_FORMS)
        if (!entry.text[form])
          violations.push({
            file,
            entry: entry.id,
            form,
            kind: "coverage",
            found: "form is missing",
          });
  }
  return violations;
}

const PERSONAL_STARTS: Record<GrammaticalForm, string> = {
  feminine: "U niej ",
  masculine: "U niego ",
  neutral: "U tej osoby ",
};
const PERSONAL_WORDS = ["zwykle", "zazwyczaj"];

/**
 * The style of one `personalText` form: its start, one of the words "zwykle"
 * and "zazwyczaj", and a wording different from the plain `text`.
 */
export function checkPersonalStyle(
  text: string,
  form: GrammaticalForm,
  plain: string | undefined,
): Hit[] {
  const hits: Hit[] = [];
  if (!text.startsWith(PERSONAL_STARTS[form]))
    hits.push({
      kind: "personal-style",
      found: `must start with "${PERSONAL_STARTS[form].trim()}"`,
    });
  if (!PERSONAL_WORDS.some((word) => hasWord(text.toLowerCase(), word)))
    hits.push({ kind: "personal-style", found: "no word zwykle or zazwyczaj" });
  if (text === plain)
    hits.push({ kind: "personal-style", found: "same as the plain text" });
  return hits;
}

/** Reports topics with fewer than `minimum` templates that have `personalText`. */
export function checkPersonalCoverage(
  library: ContentLibrary,
  topics: readonly DetailTopic[],
  minimum: number,
): Violation[] {
  const violations: Violation[] = [];
  for (const topic of topics) {
    const count = library.detailedTemplates.entries.filter(
      (entry) => entry.topic === topic && entry.personalText !== undefined,
    ).length;
    if (count < minimum)
      violations.push({
        file: detailedFileName(topic),
        entry: "",
        form: "",
        kind: "coverage",
        found: `${String(count)} templates with personalText, minimum ${String(minimum)}`,
      });
  }
  return violations;
}
