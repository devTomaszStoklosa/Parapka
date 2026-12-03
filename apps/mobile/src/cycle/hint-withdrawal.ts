import type { CalendarDate } from "@parapka/domain";
import type { ContentChange } from "@parapka/protocol";

import { changeHlc } from "../checkin/sealed-codec";
import type { ConsentRepository } from "../consent/consent-repository";
import { changeChannel } from "../data/change-listeners";
import type { LocalDatabase } from "../data/local-database";
import type { NextHlc, SyncHandler } from "../sync/handler-registry";
import type { PauseRepository } from "../sync/pause-repository";
import type { DetailSettings } from "./detail-settings";
import type { HintRepository } from "./hint-repository";
import type { ReceivedHintRepository } from "./received-hint-repository";

export const HINT_WITHDRAWAL_ENTITY = "HintWithdrawal";
const ID = "hints";
const COLLECTION = "hint-withdrawal";
const MARKER = "state";
const DETAIL = "detail";
const IDS = "ids";
const ALL = "all";
const ACTIVE = "active";
const TIER = "detailed";
const MAX_IDS = 100;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** What the partner sees of the own hints: sent, held back, or taken back. */
type State = "shared" | "paused" | "withdrawn";

interface Deps {
  database: LocalDatabase;
  today: () => CalendarDate;
  consent: Pick<ConsentRepository, "isShared">;
  pause: Pick<PauseRepository, "isPaused">;
  hints: Pick<HintRepository, "resendFrom">;
  detail: Pick<DetailSettings, "allowedTopics" | "subscribe">;
  received: Pick<
    ReceivedHintRepository,
    "forgetSent" | "forgetByIds" | "forgetByTier"
  >;
}

/** The `id` of the sent hints of a topic that was turned off, until the command leaves. */
export interface WithdrawalQueue {
  add(ids: readonly string[]): Promise<void>;
}

export function createWithdrawalQueue(
  database: LocalDatabase,
): WithdrawalQueue {
  const changes = changeChannel(database, COLLECTION);
  return {
    add: async (ids) => {
      if (ids.length === 0) return;
      const queued = await queuedIds(database);
      await database.put(COLLECTION, IDS, [...new Set([...queued, ...ids])]);
      changes.notify();
    },
  };
}

async function queuedIds(database: LocalDatabase): Promise<string[]> {
  const value = await database.get(COLLECTION, IDS);
  return Array.isArray(value) ? (value as string[]) : [];
}

/** The ids of a command, when the value is a valid list. */
function idsOf(change: ContentChange): string[] | undefined {
  if (change.op !== "upsert") return undefined;
  const value = change.fields.ids?.value;
  return Array.isArray(value) &&
    value.length <= MAX_IDS &&
    value.every((id) => typeof id === "string")
    ? value
    : undefined;
}

/** The scope of a command, `all` or the first date, when its value is valid. */
function scopeOf(change: ContentChange): CalendarDate | null | undefined {
  if (change.op !== "upsert") return undefined;
  const value = change.fields.from?.value;
  if (value === ALL) return null;
  return typeof value === "string" && DATE.test(value) ? value : undefined;
}

const commandOf = (
  name: string,
  value: string | string[],
  hlc: string,
): ContentChange => ({
  entity: HINT_WITHDRAWAL_ENTITY,
  id: ID,
  op: "upsert",
  fields: { [name]: { value, hlc } },
});

/** The command that takes back the detailed hints, once `collect` finds the need. */
interface DetailStep {
  command: { name: "ids" | "tier"; value: string | string[] } | null;
  /** The `id` of the command, removed from the queue once it is saved. */
  sent: string[];
}

/**
 * What the partner still has of the detailed hints: one command for the
 * topics turned off (`ids`) or, when no topic is allowed any more, one for
 * the whole tier. The state follows from the settings and the marker, so an
 * interrupted run loses no command; without a shared CYCLE_HINTS nothing was
 * sent and the command is not made.
 */
async function detailStep(
  deps: Pick<Deps, "database" | "consent" | "detail">,
): Promise<DetailStep> {
  const { database, consent, detail } = deps;
  const allowed = (await detail.allowedTopics()).length > 0;
  const was = await database.get(COLLECTION, DETAIL);
  const ids = (await queuedIds(database)).slice(0, MAX_IDS);
  if (!(await consent.isShared("CYCLE_HINTS"))) {
    await database.delete(COLLECTION, IDS);
    await database.put(COLLECTION, DETAIL, allowed ? ACTIVE : "none");
    return { command: null, sent: [] };
  }
  if (allowed) {
    if (was !== ACTIVE) await database.put(COLLECTION, DETAIL, ACTIVE);
    const command = ids.length > 0 ? { name: IDS, value: ids } : null;
    return { command: command as DetailStep["command"], sent: ids };
  }
  if (was !== ACTIVE) {
    await database.delete(COLLECTION, IDS);
    return { command: null, sent: [] };
  }
  return { command: { name: "tier", value: TIER }, sent: [] };
}

/** Removes from the queue what the saved envelope carried; the tier command ends the detail state. */
async function finishDetail(database: LocalDatabase, step: DetailStep) {
  const { command, sent } = step;
  if (command?.name === "tier") {
    await database.put(COLLECTION, DETAIL, "none");
    await database.delete(COLLECTION, IDS);
  } else if (command !== null) {
    const queued = await queuedIds(database);
    const left = queued.filter((id) => !sent.includes(id));
    await database.put(COLLECTION, IDS, left);
  }
}

/** Asks for a sync on a change of the detail settings or of the queue. */
function listenTo(
  { database, detail }: Pick<Deps, "database" | "detail">,
  listener: () => void,
) {
  const stops = [
    detail.subscribe(listener),
    changeChannel(database, COLLECTION).subscribe(listener),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}

/** Removes the hints of the partner that a command names, up to its HLC. */
async function applyCommand(received: Deps["received"], change: ContentChange) {
  if (change.op !== "upsert" || Object.keys(change.fields).length === 0) return;
  const until = changeHlc(change);
  const ids = idsOf(change);
  if (ids !== undefined) await received.forgetByIds(ids, until);
  if (change.fields.tier?.value === TIER) {
    await received.forgetByTier(TIER, until);
  }
  const from = scopeOf(change);
  if (from !== undefined) await received.forgetSent(from, until);
}

const desiredState = async ({
  consent,
  pause,
}: Pick<Deps, "consent" | "pause">): Promise<State> => {
  if (!(await consent.isShared("CYCLE_HINTS"))) return "withdrawn";
  return (await pause.isPaused()) ? "paused" : "shared";
};

/**
 * Takes back the own hints from the phone of the partner (FR-PAIR-05,
 * FR-PAIR-06, FR-CYC-13). The marker keeps the state the partner can see.
 * A pause sends one command "remove from today", turning CYCLE_HINTS off one
 * command "remove all"; the command says neither why nor anything of the
 * cycle. It has no category, so it goes whatever the consent and the pause
 * say. The marker moves to the new state only after the envelope is saved
 * (`committed`), so an interrupted save loses no command. When the hints
 * return, the own hints of today and later are sent anew.
 */
export function createHintWithdrawalHandler(deps: Deps): SyncHandler {
  const { database, today, hints, received } = deps;
  let target: State | null = null;
  let step: DetailStep = { command: null, sent: [] };
  const collectState = async (nextHlc: NextHlc) => {
    target = null;
    const now = await desiredState(deps);
    const was = (await database.get(COLLECTION, MARKER)) as State | null;
    if (was === now) return [];
    const command =
      now === "withdrawn" ? ALL : now === "paused" ? today() : null;
    // Nothing was sent when the marker is empty, and a command is only for
    // a state that the partner sees as shared.
    if (was === null || was === "withdrawn" || command === null) {
      if (now === "shared" && was !== null) await hints.resendFrom(today());
      await database.put(COLLECTION, MARKER, now);
      return [];
    }
    target = now;
    return [commandOf("from", command, nextHlc())];
  };
  return {
    entity: HINT_WITHDRAWAL_ENTITY,
    category: null,
    subscribe: (listener) => listenTo(deps, listener),
    collect: async (nextHlc: NextHlc) => {
      const state = await collectState(nextHlc);
      step = await detailStep(deps);
      const { command } = step;
      return command === null
        ? state
        : [...state, commandOf(command.name, command.value, nextHlc())];
    },
    committed: async () => {
      const done = step;
      step = { command: null, sent: [] };
      await finishDetail(database, done);
      if (target === null) return;
      const state = target;
      target = null;
      await database.put(COLLECTION, MARKER, state);
    },
    forgetReceived: async () => {
      target = null;
      step = { command: null, sent: [] };
      for (const key of [MARKER, DETAIL, IDS]) {
        await database.delete(COLLECTION, key);
      }
    },
    apply: (change: ContentChange) => applyCommand(received, change),
  };
}
