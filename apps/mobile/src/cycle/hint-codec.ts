import type { CalendarDate, HintCategory, HintTier } from "@parapka/domain";
import type { ContentChange } from "@parapka/protocol";
import type { Change } from "@parapka/sync";

import type { NextHlc } from "../sync/handler-registry";

/** The entity of a hint in the state, in the envelope and in the merge. */
export const ENTITY = "Hint";
export const MAX_TEXT_LENGTH = 120;

export const CATEGORIES: readonly HintCategory[] = [
  "relief",
  "tenderness",
  "attention",
  "space",
  "appreciation",
];
export const STATUSES = ["scheduled", "skipped", "replaced"] as const;
export type HintStatus = (typeof STATUSES)[number];
export const TIERS: readonly HintTier[] = ["basic", "detailed"];

/**
 * The only fields of a hint that leave the phone (FR-CYC-09): the text, its
 * category, the day, the status and the tier. The template and the content version stay.
 */
export interface SentHint {
  readonly forDate: CalendarDate;
  readonly text: string;
  readonly category: HintCategory;
  readonly status: HintStatus;
  readonly tier: HintTier;
}

export interface Pending {
  fields: SentHint | null;
  life: "delete" | "restore" | null;
}

const REQUIRED = ["forDate", "text", "category", "status"];
const FIELDS = [...REQUIRED, "tier"];

/** A missing or unknown tier is basic: only basic hints existed before it. */
const tierOf = (value: unknown): HintTier =>
  isValidField("tier", value) ? (value as HintTier) : "basic";

/** True when a value may be kept as the field. */
export function isValidField(name: string, value: unknown): boolean {
  switch (name) {
    case "forDate":
      return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
    case "text":
      return (
        typeof value === "string" &&
        value.trim() !== "" &&
        value.length <= MAX_TEXT_LENGTH
      );
    case "category":
      return CATEGORIES.includes(value as HintCategory);
    case "tier":
      return TIERS.includes(value as HintTier);
    default:
      return name === "status" && STATUSES.includes(value as HintStatus);
  }
}

/**
 * The values of the fields when the four required ones are valid, else null;
 * the tier is optional and normalized.
 */
export function validHint(values: Record<string, unknown>): SentHint | null {
  return REQUIRED.every((name) => isValidField(name, values[name]))
    ? ({
        ...Object.fromEntries(REQUIRED.map((name) => [name, values[name]])),
        tier: tierOf(values["tier"]),
      } as unknown as SentHint)
    : null;
}

/** The value of a field of a sent hint; a record from before the tier is basic. */
const valueOf = (fields: SentHint, name: string) =>
  name === "tier" ? tierOf(fields.tier) : fields[name as keyof SentHint];

export function stampPending(
  id: string,
  { fields, life }: Pending,
  nextHlc: NextHlc,
): ContentChange[] {
  const changes: ContentChange[] = [];
  if (fields !== null) {
    const stamped: Record<string, { value: unknown; hlc: string }> = {};
    for (const name of FIELDS) {
      stamped[name] = {
        value: valueOf(fields, name),
        hlc: nextHlc(),
      };
    }
    changes.push({ entity: ENTITY, id, op: "upsert", fields: stamped });
  }
  if (life !== null) {
    changes.push({ entity: ENTITY, id, op: life, hlc: nextHlc() });
  }
  return changes;
}

/**
 * Drops from pending what a collected change took over. A newer version put
 * while the change was being sent stays pending.
 */
export function settle(pending: Pending, change: ContentChange): void {
  if (change.op === "upsert") {
    const sent = pending.fields;
    if (
      sent !== null &&
      FIELDS.every((name) => valueOf(sent, name) === change.fields[name]?.value)
    ) {
      pending.fields = null;
    }
  } else if (pending.life === change.op) {
    pending.life = null;
  }
}

export const toMerge = (change: ContentChange) => change as Change;

/**
 * The change of the partner: only an upsert with the four required fields
 * valid; other fields and an invalid tier are dropped, so nothing else is saved.
 */
export function sanitize(change: ContentChange): Change | null {
  if (change.op !== "upsert") return null;
  const values = Object.fromEntries(
    FIELDS.map((name) => [name, change.fields[name]?.value]),
  );
  if (validHint(values) === null) return null;
  const fields = Object.fromEntries(
    Object.entries(change.fields).filter(
      ([name, field]) =>
        FIELDS.includes(name) && isValidField(name, field.value),
    ),
  );
  return toMerge({ ...change, fields });
}
