import { describe, expect, it } from "vitest";

import {
  EXPORTED_COLLECTIONS,
  SKIPPED_COLLECTIONS,
} from "../data-control/export-data";
import {
  BACKED_UP_COLLECTIONS,
  NOT_BACKED_UP_COLLECTIONS,
  SYNCED_BACKED_UP,
} from "./backup-collections";

describe("classification of the collections for the backup", () => {
  it("covers exactly the collections of the export", () => {
    const classified = [...BACKED_UP_COLLECTIONS, ...NOT_BACKED_UP_COLLECTIONS];
    const known = [...EXPORTED_COLLECTIONS, ...SKIPPED_COLLECTIONS];
    expect(new Set(classified)).toEqual(new Set(known));
  });

  it("does not put a collection in both lists", () => {
    const both = BACKED_UP_COLLECTIONS.filter((name) =>
      NOT_BACKED_UP_COLLECTIONS.includes(name),
    );
    expect(both).toEqual([]);
    const all = [...BACKED_UP_COLLECTIONS, ...NOT_BACKED_UP_COLLECTIONS];
    expect(new Set(all).size).toBe(all.length);
  });

  it("backs up every synced collection", () => {
    for (const name of SYNCED_BACKED_UP) {
      expect(BACKED_UP_COLLECTIONS).toContain(name);
    }
  });
});
