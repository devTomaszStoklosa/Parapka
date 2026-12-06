import type { Sodium } from "@parapka/crypto";

export function keyGroups(formatted: string): string[] {
  return formatted.split("-");
}

function normalize(text: string): string {
  return text
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
}

export function pickGroups(sodium: Sodium, total: number, count = 3): number[] {
  if (!(1 <= count && count <= total && total <= 256)) {
    throw new RangeError("pickGroups: need 1 <= count <= total <= 256");
  }
  const limit = Math.floor(256 / total) * total;
  const picked = new Set<number>();
  while (picked.size < count) {
    for (const byte of sodium.randomBytes(count * 4)) {
      if (byte < limit && picked.size < count) picked.add(byte % total);
    }
  }
  return [...picked].sort((a, b) => a - b);
}

export function groupsMatch(
  formatted: string,
  picks: readonly number[],
  answers: readonly string[],
): boolean {
  if (picks.length !== answers.length) return false;
  const groups = keyGroups(formatted);
  return picks.every(
    (index, i) =>
      normalize(answers[i] ?? "") === normalize(groups[index] ?? ""),
  );
}
