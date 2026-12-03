export const PHASES = [
  "menstruation",
  "follicular",
  "periovulatory",
  "luteal",
  "premenstrual",
] as const;
export type Phase = (typeof PHASES)[number];

export const HINT_CATEGORIES = [
  "relief",
  "tenderness",
  "attention",
  "space",
  "appreciation",
] as const;
export type HintCategory = (typeof HINT_CATEGORIES)[number];

export const HINT_TIERS = ["basic", "detailed"] as const;
export type HintTier = (typeof HINT_TIERS)[number];

export const DETAIL_TOPICS = [
  "body_tenderness",
  "cramps",
  "energy_low",
  "sleep",
  "mood_sensitivity",
  "intimacy",
] as const;
export type DetailTopic = (typeof DETAIL_TOPICS)[number];

export const GRAMMATICAL_FORMS = ["feminine", "masculine", "neutral"] as const;
export type GrammaticalForm = (typeof GRAMMATICAL_FORMS)[number];

export const REVIEW_STATUSES = ["unreviewed", "reviewed"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const FREQUENCIES = ["often", "some", "rare"] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export const EXPECTATION_KINDS = ["may", "helps", "doctor"] as const;
export type ExpectationKind = (typeof EXPECTATION_KINDS)[number];

export type FormTexts = Record<GrammaticalForm, string>;

export interface PhaseDescription {
  phase: Phase;
  text: FormTexts;
  review: ReviewStatus;
}

export interface HintTemplate {
  id: string;
  category: HintCategory;
  text: FormTexts;
  /** Only in detailed templates: the wording of a hint that comes from a pattern. */
  personalText?: FormTexts;
  review: ReviewStatus;
  /** Absent means `basic`. */
  tier?: HintTier;
  topic?: DetailTopic;
}

export interface SymptomExpectation {
  id: string;
  /** `any` only for `doctor` entries. */
  phase: Phase | "any";
  kind: ExpectationKind;
  /** Required for `may`, forbidden for the other kinds. */
  frequency?: Frequency;
  text: FormTexts;
  review: ReviewStatus;
}

export interface EngineRule {
  id: string;
  topic?: DetailTopic;
  // The meaning of the condition belongs to the hint engine, not to the library.
  when: Record<string, unknown>;
  categories: HintCategory[];
  priority: number;
}

export interface ContentFile<T> {
  contentVersion: number;
  entries: T[];
}

export interface ValidationError {
  file: string;
  /** Identifies the entry, for example `entries[2] ("x")`; empty for the whole file. */
  entry: string;
  message: string;
}

export type ValidationResult<T> =
  | { ok: true; value: ContentFile<T> }
  | { ok: false; errors: ValidationError[] };
