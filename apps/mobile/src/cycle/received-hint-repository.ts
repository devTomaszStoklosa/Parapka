import {
  HINT_HISTORY_DAYS,
  type CalendarDate,
  type HintCategory,
} from "@parapka/domain";
import type { ContentChange } from "@parapka/protocol";
import {
  applyChange,
  emptyEntityState,
  entityValues,
  type EntityState,
} from "@parapka/sync";

import { changeChannel } from "../data/change-listeners";
import type { JsonValue, LocalDatabase } from "../data/local-database";
import { ENTITY, sanitize, validHint, type SentHint } from "./hint-codec";
import { HINT_REACTIONS } from "./hint-reaction-repository";
import { addDays, HINTS } from "./hint-repository";

export const RECEIVED = "cycle-hints-received";

/** A hint of the partner: only what the partner sent (FR-CYC-09). */
export interface ReceivedHint extends SentHint {
  readonly id: string;
  readonly category: HintCategory;
}

export interface ReceivedHintRepository {
  /** The hint for the day of this phone, or null. */
  today(): Promise<ReceivedHint | null>;
  /** The hints of the last 14 days before today, the newest first. */
  history(): Promise<ReceivedHint[]>;
  subscribe(listener: () => void): () => void;
  /** Removes every received hint (the pair is over). */
  forgetReceived(): Promise<void>;
  /**
   * Removes the hints for the days from `from` (every day when null) whose
   * newest field is not later than `until`, the HLC of the command of the
   * partner; a hint sent after the command stays.
   */
  forgetSent(from: CalendarDate | null, until: string): Promise<void>;
  /** Like `forgetSent`, for the hints with these `id` (one topic taken back). */
  forgetByIds(ids: readonly string[], until: string): Promise<void>;
  /** Like `forgetSent`, for the detailed hints (the whole tier taken back). */
  forgetByTier(tier: "detailed", until: string): Promise<void>;
  /** Takes in a change of the partner; an invalid one is skipped. */
  merge(change: ContentChange): Promise<void>;
}

interface ReceivedRecord {
  state: EntityState;
}

/** Removes a received hint with the reaction to it. */
async function remove(database: LocalDatabase, id: string) {
  await database.delete(RECEIVED, id);
  await database.delete(HINT_REACTIONS, id);
}

/** Removes the hints that `matches` whose newest field is not later than `until`. */
async function forgetMatching(
  database: LocalDatabase,
  matches: (hint: { id: string; forDate: string; tier?: string }) => boolean,
  until: string,
) {
  let removed = 0;
  for (const { id, value } of await database.list(RECEIVED)) {
    const { state } = value as unknown as ReceivedRecord;
    const hint = validHint(entityValues(state) ?? {});
    const newest = Object.values(state.fields).map(({ hlc }) => hlc);
    const found = { id, forDate: hint?.forDate ?? "", tier: hint?.tier };
    // The text form of an HLC is ordered like the HLC.
    if (!matches(found)) continue;
    if (newest.some((hlc) => hlc > until)) continue;
    await remove(database, id);
    removed += 1;
  }
  return removed;
}

/** The stored hints and the removal of those older than 14 days. */
function createStore(database: LocalDatabase, today: () => CalendarDate) {
  const changes = changeChannel(database, RECEIVED);
  const all = async () => {
    const found = await database.list(RECEIVED);
    return found.map(({ id, value }) => ({
      id,
      hint: validHint(
        entityValues((value as unknown as ReceivedRecord).state) ?? {},
      ),
    }));
  };
  const prune = async () => {
    const from = addDays(today(), -HINT_HISTORY_DAYS);
    const old = (await all()).filter(
      ({ hint }) => (hint?.forDate ?? "") < from,
    );
    for (const { id } of old) await remove(database, id);
    if (old.length > 0) changes.notify();
  };
  const list = async () => {
    await prune();
    return (await all()).flatMap(({ id, hint }) =>
      hint === null ? [] : [{ ...hint, id }],
    );
  };
  const forget = async (
    matches: Parameters<typeof forgetMatching>[1],
    until: string,
  ) => {
    if ((await forgetMatching(database, matches, until)) > 0) changes.notify();
  };
  const forgetting = {
    forgetSent: (from: CalendarDate | null, until: string) =>
      forget(({ forDate }) => from === null || forDate >= from, until),
    forgetByIds: (ids: readonly string[], until: string) =>
      forget(({ id }) => ids.includes(id), until),
    forgetByTier: (tier: "detailed", until: string) =>
      forget((hint) => hint.tier === tier, until),
  };
  return { changes, prune, list, forgetting };
}

/**
 * The hints of the partner, in a collection of their own, read-only for the
 * app. The merge keeps the newer version of a day; hints older than 14 days
 * by the clock of this phone are removed.
 */
export function createReceivedHintRepository(deps: {
  database: LocalDatabase;
  today: () => CalendarDate;
}): ReceivedHintRepository {
  const { database } = deps;
  const { changes, prune, list, forgetting } = createStore(
    database,
    deps.today,
  );
  return {
    subscribe: changes.subscribe,
    today: async () =>
      (await list()).find(({ forDate }) => forDate === deps.today()) ?? null,
    history: async () =>
      (await list())
        .filter(({ forDate }) => forDate < deps.today())
        .sort((a, b) => b.forDate.localeCompare(a.forDate)),
    forgetReceived: async () => {
      for (const { id } of await database.list(RECEIVED)) {
        await remove(database, id);
      }
      changes.notify();
    },
    ...forgetting,
    merge: async (change) => {
      // Only the generator of a hint changes it, never the partner.
      if ((await database.get(HINTS, change.id)) !== null) return;
      const incoming = sanitize(change);
      if (incoming === null) return;
      const known = (await database.get(
        RECEIVED,
        change.id,
      )) as unknown as ReceivedRecord | null;
      const state = applyChange(
        known?.state ?? emptyEntityState(ENTITY, change.id),
        incoming,
      );
      const record: ReceivedRecord = { state };
      await database.put(RECEIVED, change.id, record as unknown as JsonValue);
      changes.notify();
      await prune();
    },
  };
}
