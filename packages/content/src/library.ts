import {
  DETAIL_TOPICS,
  type ContentFile,
  type DetailTopic,
  type EngineRule,
  type HintTemplate,
  type PhaseDescription,
  type SymptomExpectation,
  type ValidationError,
  type ValidationResult,
} from "./types.js";
import {
  validateDetailedTemplateFile,
  validateEngineRuleFile,
  validateExpectationFile,
  validateHintTemplateFile,
  validatePhaseFile,
} from "./validate.js";

export interface ContentLibrary {
  phases: ContentFile<PhaseDescription>;
  hintTemplates: ContentFile<HintTemplate>;
  /** Entries of all detailed files; the version is the largest of the files. */
  detailedTemplates: ContentFile<HintTemplate>;
  engineRules: ContentFile<EngineRule>;
  expectations: ContentFile<SymptomExpectation>;
}

export type LoadResult =
  | { ok: true; library: ContentLibrary }
  | { ok: false; errors: ValidationError[] };

export const PHASES_FILE = "phases.json";
export const HINT_TEMPLATES_FILE = "hint-templates.json";
export const ENGINE_RULES_FILE = "engine-rules.json";
export const EXPECTATIONS_FILE = "symptom-expectations.json";

/** The detailed file of a topic: `sleep` -> `hint-templates-detailed-sleep.json`. */
export const detailedFileName = (topic: DetailTopic): string =>
  `hint-templates-detailed-${topic.replaceAll("_", "-")}.json`;

export const KNOWN_FILES: readonly string[] = [
  PHASES_FILE,
  HINT_TEMPLATES_FILE,
  ENGINE_RULES_FILE,
  EXPECTATIONS_FILE,
  ...DETAIL_TOPICS.map(detailedFileName),
];

function mergeDetailed(
  files: (ContentFile<HintTemplate> | undefined)[],
): ContentFile<HintTemplate> {
  return {
    contentVersion: Math.max(0, ...files.map((f) => f?.contentVersion ?? 0)),
    entries: files.flatMap((f) => f?.entries ?? []),
  };
}

/** The `id` of a template is unique across the basic and all detailed files. */
function duplicateIds(entries: HintTemplate[]): ValidationError[] {
  const seen = new Set<string>();
  const errors: ValidationError[] = [];
  for (const { id } of entries) {
    if (seen.has(id))
      errors.push({
        file: "hint-templates",
        entry: JSON.stringify(id),
        message: `duplicate id ${JSON.stringify(id)} across template files`,
      });
    seen.add(id);
  }
  return errors;
}

const baseName = (path: string): string => path.split(/[\\/]/).pop() ?? path;

function indexFiles(
  files: Record<string, unknown>,
  errors: ValidationError[],
): Map<string, { path: string; data: unknown }> {
  const byName = new Map<string, { path: string; data: unknown }>();
  for (const [path, data] of Object.entries(files)) {
    const name = baseName(path);
    if (!KNOWN_FILES.includes(name))
      errors.push({ file: path, entry: "", message: "unknown content file" });
    else byName.set(name, { path, data });
  }
  return byName;
}

type Indexed = Map<string, { path: string; data: unknown }>;

function loadFile<T>(
  byName: Indexed,
  errors: ValidationError[],
  name: string,
  validate: (file: string, data: unknown) => ValidationResult<T>,
): ContentFile<T> | undefined {
  const found = byName.get(name);
  if (!found) {
    errors.push({ file: name, entry: "", message: "content file is missing" });
    return undefined;
  }
  const result = validate(found.path, found.data);
  if (!result.ok) {
    errors.push(...result.errors);
    return undefined;
  }
  return result.value;
}

/**
 * Validates parsed content files, keyed by path, and builds the library.
 * Files with an unknown name and missing files are errors.
 */
export function loadLibrary(files: Record<string, unknown>): LoadResult {
  const errors: ValidationError[] = [];
  const byName = indexFiles(files, errors);

  const load = <T>(
    name: string,
    validate: (file: string, data: unknown) => ValidationResult<T>,
  ) => loadFile(byName, errors, name, validate);

  const phases = load(PHASES_FILE, validatePhaseFile);
  const hintTemplates = load(HINT_TEMPLATES_FILE, validateHintTemplateFile);
  const engineRules = load(ENGINE_RULES_FILE, validateEngineRuleFile);
  const expectations = load(EXPECTATIONS_FILE, validateExpectationFile);
  const detailedTemplates = mergeDetailed(
    DETAIL_TOPICS.map((topic) =>
      load(detailedFileName(topic), (file, data) =>
        validateDetailedTemplateFile(file, data, topic),
      ),
    ),
  );
  errors.push(
    ...duplicateIds([
      ...(hintTemplates?.entries ?? []),
      ...detailedTemplates.entries,
    ]),
  );

  if (
    errors.length > 0 ||
    !phases ||
    !hintTemplates ||
    !engineRules ||
    !expectations
  )
    return { ok: false, errors };
  return {
    ok: true,
    library: {
      phases,
      hintTemplates,
      detailedTemplates,
      engineRules,
      expectations,
    },
  };
}

export function formatError(error: ValidationError): string {
  const entry = error.entry ? `: ${error.entry}` : "";
  return `${error.file}${entry}: ${error.message}`;
}
