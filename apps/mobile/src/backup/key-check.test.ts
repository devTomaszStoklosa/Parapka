import { formatRecoveryKey, generateRecoveryKey } from "@parapka/crypto";
import type { Sodium } from "@parapka/crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { createWebSodium } from "../platform/web-sodium";
import { groupsMatch, keyGroups, pickGroups } from "./key-check";

let sodium: Sodium;
let formatted: string;

beforeAll(async () => {
  sodium = await createWebSodium();
  formatted = formatRecoveryKey(sodium, generateRecoveryKey(sodium));
});

describe("keyGroups", () => {
  it("splits the key into 9 groups, the last with 2 characters", () => {
    const groups = keyGroups(formatted);
    expect(groups).toHaveLength(9);
    expect(groups[8]).toHaveLength(2);
  });
});

describe("pickGroups", () => {
  it.each([
    ["count above total", 2, 3],
    ["count 0", 9, 0],
    ["total 0", 0, 3],
    ["total 257", 257, 3],
  ])("rejects %s", (_, total, count) => {
    expect(() => pickGroups(sodium, total, count)).toThrow(RangeError);
  });

  it("returns 3 distinct ascending valid indexes", () => {
    for (let i = 0; i < 200; i += 1) {
      const picks = pickGroups(sodium, 9);
      expect(new Set(picks).size).toBe(3);
      expect(picks).toEqual([...picks].sort((a, b) => a - b));
      for (const p of picks) {
        expect(p).toBeGreaterThanOrEqual(0);
        expect(p).toBeLessThan(9);
      }
    }
  });

  it("rejects bytes outside the unbiased range and duplicates", () => {
    const batches = [
      new Uint8Array([255, 254, 253, 252, 1, 1, 10, 20, 255, 255, 255, 255]),
      new Uint8Array([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]),
    ];
    let call = 0;
    const fake = {
      randomBytes: () => batches[call++] ?? new Uint8Array(12),
    } as unknown as Sodium;
    // limit is 252: 1 -> 1, 1 dup, 10 -> 1 dup, 20 -> 2, then 2 dup, 3 -> 3
    expect(pickGroups(fake, 9)).toEqual([1, 2, 3]);
  });
});

describe("groupsMatch", () => {
  const picks = [0, 4, 8];
  const right = (): string[] =>
    picks.map((i) => keyGroups(formatted)[i] as string);

  it("accepts exact answers", () => {
    expect(groupsMatch(formatted, picks, right())).toBe(true);
  });

  it("accepts lower case, spaces and o/i/l like parseRecoveryKey", () => {
    const loose = right().map((g) => ` ${g.toLowerCase()} `);
    expect(groupsMatch(formatted, picks, loose)).toBe(true);
    expect(groupsMatch("0111-ABCD", [0], ["oil1"])).toBe(true);
  });

  it("rejects a wrong group and different lengths", () => {
    const wrong = right();
    wrong[1] = "ZZZZ";
    expect(groupsMatch(formatted, picks, wrong)).toBe(false);
    expect(groupsMatch(formatted, picks, right().slice(0, 2))).toBe(false);
  });

  it("rejects a missing group", () => {
    expect(groupsMatch("AAAA", [3], ["AAAA"])).toBe(false);
  });
});
