import type { PairKeys } from "@parapka/crypto";
import type { Clock } from "@parapka/domain";

import { changeChannel } from "../data/change-listeners";
import type { JsonValue, LocalDatabase } from "../data/local-database";
import { systemClock } from "../platform/clock";
import type { KeyStore } from "../platform/key-store";

const COLLECTION = "pair";
const ID = "current";
const SEND_KEY = "pair/send";
const RECEIVE_KEY = "pair/receive";

export type PairState = "pending-confirmation" | "confirmed";

/** The state of the commitment and nonce exchange, kept until it ends. */
export interface Handshake {
  readonly invitationId: string;
  readonly role: "inviter" | "acceptor";
  /** Base64url, 32 bytes. */
  readonly ownNonce: string;
  /** Only the role `inviter`: the commitment of B saved before the own nonce is revealed, base64url, 32 bytes. */
  readonly commit?: string;
}

/** What the database holds about the pair: no key material of the pair. */
export interface Pair {
  readonly pairMailboxId: string;
  /** The device id of the partner; null on B's side until sync (#110) learns it. */
  readonly deviceId: string | null;
  /** Base64url public keys of the partner. */
  readonly signingPublicKey: string;
  readonly agreementPublicKey: string;
  readonly state: PairState;
  /** When the pair was confirmed; absent in records from before it was kept. */
  readonly confirmedAtMs?: number;
  /** Present while the exchange of the commitment and nonces goes on. */
  readonly handshake?: Handshake;
  /** Six digits, saved when the exchange ends. */
  readonly safetyCode?: string;
}

export interface PairRepository {
  /** The pair in any state, or null. */
  current(): Promise<Pair | null>;
  /** Only a `confirmed` pair. */
  activePair(): Promise<Pair | null>;
  /** Saves the pair as `pending-confirmation` with its keys. */
  savePending(pair: Omit<Pair, "state">, keys: PairKeys): Promise<void>;
  confirm(): Promise<void>;
  /** Saves the safety code and drops the handshake; does nothing without a pair. */
  completeHandshake(safetyCode: string): Promise<void>;
  /**
   * Fills in the device id of the partner when it is still unknown; never
   * overwrites a known one. Returns the pair after the call, or null.
   */
  setPartnerDeviceId(deviceId: string): Promise<Pair | null>;
  /** The keys of the current pair, or null. */
  keys(): Promise<PairKeys | null>;
  /** Removes the pair and its keys. */
  remove(): Promise<void>;
  /** Calls the listener after every change of the pair; returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
}

async function fillDeviceId(
  deviceId: string,
  current: () => Promise<Pair | null>,
  write: (pair: Pair) => Promise<void>,
  notify: () => void,
): Promise<Pair | null> {
  const pair = await current();
  if (!pair || pair.deviceId !== null) return pair;
  const updated = { ...pair, deviceId };
  await write(updated);
  notify();
  return updated;
}

async function finishHandshake(
  safetyCode: string,
  current: () => Promise<Pair | null>,
  write: (pair: Pair) => Promise<void>,
  notify: () => void,
): Promise<void> {
  const pair = await current();
  if (!pair) return;
  await write({ ...withoutHandshake(pair), safetyCode });
  notify();
}

function withoutHandshake(pair: Pair): Omit<Pair, "handshake"> {
  const copy: { -readonly [K in keyof Pair]: Pair[K] } = { ...pair };
  delete copy.handshake;
  return copy;
}

export function createPairRepository(
  database: LocalDatabase,
  keyStore: KeyStore,
  clock: Clock = systemClock,
): PairRepository {
  const changes = changeChannel(database, COLLECTION);
  const current = async () =>
    (await database.get(COLLECTION, ID)) as Pair | null;
  const write = (pair: Pair) =>
    database.put(COLLECTION, ID, pair as unknown as JsonValue);
  return {
    subscribe: changes.subscribe,
    current,
    activePair: async () => {
      const pair = await current();
      return pair?.state === "confirmed" ? pair : null;
    },
    // Keys go first, so a record in the database always has its keys.
    savePending: async (pair, keys) => {
      await keyStore.set(SEND_KEY, keys.sendKey);
      await keyStore.set(RECEIVE_KEY, keys.receiveKey);
      await write({ ...pair, state: "pending-confirmation" });
      changes.notify();
    },
    confirm: async () => {
      const pair = await current();
      if (!pair) return;
      await write({
        ...pair,
        state: "confirmed",
        confirmedAtMs: clock.nowMs(),
      });
      changes.notify();
    },
    completeHandshake: (safetyCode) =>
      finishHandshake(safetyCode, current, write, changes.notify),
    setPartnerDeviceId: (deviceId) =>
      fillDeviceId(deviceId, current, write, changes.notify),
    keys: async () => {
      const sendKey = await keyStore.get(SEND_KEY);
      const receiveKey = await keyStore.get(RECEIVE_KEY);
      return sendKey && receiveKey ? { sendKey, receiveKey } : null;
    },
    remove: async () => {
      await database.delete(COLLECTION, ID);
      await keyStore.delete(SEND_KEY);
      await keyStore.delete(RECEIVE_KEY);
      changes.notify();
    },
  };
}
