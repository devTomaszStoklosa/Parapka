import type { CyclePattern } from "@parapka/domain";

import { pl } from "../i18n/pl";
import { t } from "../i18n";

const SIGNALS: Readonly<Record<string, string>> = pl.patterns.signal;
const TAGS: Readonly<Record<string, string>> = pl.cycle.wellbeing.tag;

/** "tkliwe piersi" for a tag, "niższą energię" for a rating signal. */
export function signalLabel(signal: string): string {
  const tag = TAGS[signal];
  return tag === undefined ? (SIGNALS[signal] ?? signal) : tag.toLowerCase();
}

function sentence(
  axis: CyclePattern["axis"],
  from: number,
  to: number,
  list: string,
): string {
  if (axis === "start") {
    return from === to
      ? t("patterns.startOne", { day: from, list })
      : t("patterns.start", { from, to, list });
  }
  if (from !== to) return t("patterns.end", { from, to, list });
  return from === 1
    ? t("patterns.endFirst", { list })
    : t("patterns.endOne", { day: from, list });
}

/**
 * One sentence for every axis and range of days; the patterns of the same
 * range are joined into one list. Pure.
 */
export function patternSentences(patterns: readonly CyclePattern[]): string[] {
  const groups = new Map<string, CyclePattern[]>();
  for (const pattern of patterns) {
    const key = `${pattern.axis}:${String(pattern.fromDay)}:${String(pattern.toDay)}`;
    groups.set(key, [...(groups.get(key) ?? []), pattern]);
  }
  return [...groups.values()].map((group) => {
    const [first] = group;
    const list = group.map((p) => signalLabel(p.signal)).join(", ");
    return sentence(
      first?.axis ?? "start",
      first?.fromDay ?? 0,
      first?.toDay ?? 0,
      list,
    );
  });
}
