import type { GeneratedHint } from "@parapka/domain";
import { describe, expect, it } from "vitest";

import { createMemoryDatabase } from "../data/memory-database";
import {
  createHintRepository,
  HINTS,
  type HintRecord,
} from "./hint-repository";

const hint = (
  date: string,
  extra: Partial<GeneratedHint> = {},
): GeneratedHint => ({
  templateId: `t-${date}`,
  contentVersion: 3,
  category: "relief",
  date,
  text: `Tekst ${date}`,
  ...extra,
});

const detailed = (date: string, topic: "cramps" | "sleep") =>
  hint(date, { tier: "detailed", topic });

function setup() {
  const database = createMemoryDatabase();
  let counter = 0;
  const hints = createHintRepository({
    database,
    newId: () => `h${String(++counter)}`,
  });
  const recordOf = async (id: string) =>
    (await database.get(HINTS, id)) as unknown as HintRecord;
  /** Marks a record as sent: the state holds the fields, as after a commit. */
  const markSent = async (id: string) => {
    const record = await recordOf(id);
    const hlc = "000000000000001-00000-a";
    const fields = Object.entries(record.pending.fields ?? {}).map(
      ([name, value]) => [name, { value: value as never, hlc }] as const,
    );
    record.state = { ...record.state, fields: Object.fromEntries(fields) };
    record.pending.fields = null;
    await database.put(HINTS, id, record as never);
  };
  return { database, hints, markSent, recordOf };
}

describe("the topic of a hint", () => {
  it("is saved with the hint and survives a change of the status", async () => {
    const { hints } = setup();
    await hints.put(detailed("2026-11-14", "cramps"));
    expect(await hints.forDate("2026-11-14")).toMatchObject({
      topic: "cramps",
    });
    await hints.setStatus("2026-11-14", "skipped");
    expect(await hints.forDate("2026-11-14")).toMatchObject({
      status: "skipped",
      topic: "cramps",
    });
  });

  it("is saved with a candidate that replaces the hint, and dropped with a basic one", async () => {
    const { hints } = setup();
    await hints.put(hint("2026-11-14"));
    expect((await hints.forDate("2026-11-14"))?.topic).toBeUndefined();
    await hints.replace(detailed("2026-11-14", "sleep"));
    expect(await hints.forDate("2026-11-14")).toMatchObject({ topic: "sleep" });
    await hints.replace(hint("2026-11-14", { templateId: "other" }));
    expect((await hints.forDate("2026-11-14"))?.topic).toBeUndefined();
  });

  it("stays on the phone after the hints are sent anew", async () => {
    const { hints } = setup();
    await hints.put(detailed("2026-11-14", "cramps"));
    await hints.resendFrom("2026-11-14");
    expect(await hints.forDate("2026-11-14")).toMatchObject({
      topic: "cramps",
    });
  });
});

describe("dropTopics", () => {
  async function filled() {
    const s = setup();
    await s.hints.put(hint("2026-11-12"));
    await s.hints.put(detailed("2026-11-13", "cramps"));
    await s.hints.put(detailed("2026-11-14", "sleep"));
    await s.hints.put(detailed("2026-11-15", "cramps"));
    await s.hints.put(hint("2026-11-16"));
    return s;
  }
  const dates = async ({ hints }: Awaited<ReturnType<typeof filled>>) =>
    (await hints.range("2026-11-01", "2026-11-30")).map(
      ({ forDate }) => forDate,
    );

  it("removes the hints of a topic that is not kept, in every day, and returns the sent ones", async () => {
    const s = await filled();
    await s.markSent("h2");
    expect(await s.hints.dropTopics(["sleep"])).toEqual(["h2"]);
    expect(await dates(s)).toEqual(["2026-11-12", "2026-11-14", "2026-11-16"]);
  });

  it("keeps the hints of the kept topics and the basic ones", async () => {
    const s = await filled();
    expect(await s.hints.dropTopics(["cramps", "sleep"])).toEqual([]);
    expect(await dates(s)).toHaveLength(5);
  });

  it("removes every detailed hint when nothing is kept", async () => {
    const s = await filled();
    await s.markSent("h2");
    await s.markSent("h3");
    expect(await s.hints.dropTopics([])).toEqual(["h2", "h3"]);
    expect(await dates(s)).toEqual(["2026-11-12", "2026-11-16"]);
  });

  it("removes a detailed hint without a topic, which cannot be told", async () => {
    const { hints, database, markSent } = setup();
    await hints.put(hint("2026-11-14", { tier: "detailed" }));
    await markSent("h1");
    expect(await hints.dropTopics(["cramps"])).toEqual(["h1"]);
    expect(await database.list(HINTS)).toEqual([]);
  });

  it("returns no id of a hint that never left the phone", async () => {
    const { hints, database, recordOf } = setup();
    await hints.put(detailed("2026-11-13", "cramps"));
    await hints.put(detailed("2026-11-14", "cramps"));
    const record = await recordOf("h2");
    record.shared = false;
    await database.put(HINTS, "h2", record as never);
    expect(await hints.dropTopics([])).toEqual([]);
    expect(await database.list(HINTS)).toEqual([]);
  });

  it("returns the id of a sent hint that turned private after a pause", async () => {
    const { hints, database, markSent, recordOf } = setup();
    await hints.put(detailed("2026-11-13", "cramps"));
    await markSent("h1");
    await hints.resendFrom("2026-11-20");
    expect((await recordOf("h1")).shared).toBe(false);
    expect(await hints.dropTopics([])).toEqual(["h1"]);
    expect(await database.list(HINTS)).toEqual([]);
  });

  it("tells the listeners only when something was removed", async () => {
    const s = await filled();
    let told = 0;
    s.hints.subscribe(() => (told += 1));
    await s.hints.dropTopics(["cramps", "sleep"]);
    expect(told).toBe(0);
    await s.hints.dropTopics([]);
    expect(told).toBe(1);
  });
});
