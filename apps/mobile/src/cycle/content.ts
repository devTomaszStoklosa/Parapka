import { loadLibrary, type ContentLibrary } from "@parapka/content";

import engineRules from "../../../../content/engine-rules.json";
import detailedBodyTenderness from "../../../../content/hint-templates-detailed-body-tenderness.json";
import detailedCramps from "../../../../content/hint-templates-detailed-cramps.json";
import detailedEnergyLow from "../../../../content/hint-templates-detailed-energy-low.json";
import detailedSleep from "../../../../content/hint-templates-detailed-sleep.json";
import detailedMoodSensitivity from "../../../../content/hint-templates-detailed-mood-sensitivity.json";
import detailedIntimacy from "../../../../content/hint-templates-detailed-intimacy.json";
import expectations from "../../../../content/symptom-expectations.json";
import hintTemplates from "../../../../content/hint-templates.json";
import phases from "../../../../content/phases.json";

/** The content files as `loadLibrary` takes them, keyed by path. */
export const CONTENT_FILES: Record<string, unknown> = {
  "phases.json": phases,
  "hint-templates.json": hintTemplates,
  "engine-rules.json": engineRules,
  "symptom-expectations.json": expectations,
  "hint-templates-detailed-body-tenderness.json": detailedBodyTenderness,
  "hint-templates-detailed-cramps.json": detailedCramps,
  "hint-templates-detailed-energy-low.json": detailedEnergyLow,
  "hint-templates-detailed-sleep.json": detailedSleep,
  "hint-templates-detailed-mood-sensitivity.json": detailedMoodSensitivity,
  "hint-templates-detailed-intimacy.json": detailedIntimacy,
};

/** The validated library, or null when a file is invalid: then no hints. */
export function loadContent(
  files: Record<string, unknown> = CONTENT_FILES,
): ContentLibrary | null {
  const result = loadLibrary(files);
  return result.ok ? result.library : null;
}
