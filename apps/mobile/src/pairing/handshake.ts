import {
  PAIR_NONCE_LENGTH,
  base64urlDecode,
  computeSafetyCodeV2,
  PAIR_COMMIT_LENGTH,
  verifyAcceptorCommit,
  type DevicePublicKeys,
  type PairParty,
  type Sodium,
} from "@parapka/crypto";

import type { Identity } from "../identity/identity";
import type { RelayClient } from "../net/relay-client";
import { RelayError } from "../net/relay-error";
import type { Handshake } from "./pair-repository";

export type HandshakeResult =
  | { readonly status: "waiting" }
  | { readonly status: "ready"; readonly safetyCode: string }
  | { readonly status: "invalid" }
  | { readonly status: "expired" }
  | { readonly status: "offline" };

export interface HandshakeDeps {
  readonly sodium: Sodium;
  readonly relay: Pick<
    RelayClient,
    | "fetchInvitationKeys"
    | "putInviterNonce"
    | "getInviterNonce"
    | "putAcceptorNonce"
    | "getAcceptorNonce"
  >;
  readonly identity: Pick<Identity, "publicKeys">;
}

const INVALID: HandshakeResult = { status: "invalid" };

/** Bytes of a canonical base64url text of the given length, or null. */
function decodeExact(text: string, length: number): Uint8Array | null {
  try {
    const bytes = base64urlDecode(text);
    return bytes.length === length ? bytes : null;
  } catch {
    return null;
  }
}

/** Maps the failures the screens handle; anything else is a bug and goes on. */
function failure(error: unknown): HandshakeResult {
  if (error instanceof RelayError) {
    if (error.kind === "notFound") return { status: "waiting" };
    if (error.kind === "expired") return { status: "expired" };
    if (error.kind === "network") return { status: "offline" };
  }
  throw error;
}

/** Writes the own nonce; a conflict means it is already there. */
async function putNonce(put: () => Promise<void>): Promise<void> {
  try {
    await put();
  } catch (error) {
    if (!(error instanceof RelayError && error.kind === "conflict"))
      throw error;
  }
}

/** A value, or the result that ends the pass. */
type Step<T> = { readonly value: T } | { readonly result: HandshakeResult };

async function attempt<T>(run: () => Promise<T>): Promise<Step<T>> {
  try {
    return { value: await run() };
  } catch (error) {
    return { result: failure(error) };
  }
}

async function ownKeys(deps: HandshakeDeps): Promise<DevicePublicKeys> {
  const own = await deps.identity.publicKeys();
  if (!own) throw new Error("The device has no keys");
  return own;
}

async function advanceInviter(
  deps: HandshakeDeps,
  handshake: Handshake,
  peer: DevicePublicKeys,
  own: PairParty,
): Promise<HandshakeResult> {
  const { sodium, relay } = deps;
  const { invitationId } = handshake;
  // The commitment must be on the relay before the own nonce is revealed.
  const keys = await attempt(() => relay.fetchInvitationKeys(invitationId));
  if ("result" in keys) return keys.result;
  const commit = decodeExact(keys.value.commit ?? "", PAIR_COMMIT_LENGTH);
  if (!commit) return INVALID;
  const put = await attempt(() =>
    putNonce(() => relay.putInviterNonce(invitationId, handshake.ownNonce)),
  );
  if ("result" in put) return put.result;
  const got = await attempt(() => relay.getAcceptorNonce(invitationId));
  if ("result" in got) return got.result;
  const nonceB = decodeExact(got.value.nonce, PAIR_NONCE_LENGTH);
  if (!nonceB || !verifyAcceptorCommit(sodium, commit, peer, nonceB)) {
    return INVALID;
  }
  return {
    status: "ready",
    safetyCode: computeSafetyCodeV2(sodium, own, { keys: peer, nonce: nonceB }),
  };
}

async function advanceAcceptor(
  deps: HandshakeDeps,
  handshake: Handshake,
  peer: DevicePublicKeys,
  own: PairParty,
): Promise<HandshakeResult> {
  const { sodium, relay } = deps;
  const { invitationId } = handshake;
  const got = await attempt(() => relay.getInviterNonce(invitationId));
  if ("result" in got) return got.result;
  const nonceA = decodeExact(got.value.nonce, PAIR_NONCE_LENGTH);
  if (!nonceA) return INVALID;
  const put = await attempt(() =>
    putNonce(() => relay.putAcceptorNonce(invitationId, handshake.ownNonce)),
  );
  if ("result" in put) return put.result;
  return {
    status: "ready",
    safetyCode: computeSafetyCodeV2(sodium, { keys: peer, nonce: nonceA }, own),
  };
}

/**
 * One idempotent pass of the exchange of the commitment and the nonces
 * (spec 7.3); run it again after a `waiting` or a lost state. `peer` holds
 * the keys of the other phone from the saved pair.
 */
export async function advanceHandshake(
  deps: HandshakeDeps,
  handshake: Handshake,
  peer: DevicePublicKeys,
): Promise<HandshakeResult> {
  const keys = await ownKeys(deps);
  const ownNonce = decodeExact(handshake.ownNonce, PAIR_NONCE_LENGTH);
  if (!ownNonce) throw new Error("The own nonce is malformed");
  const own = { keys, nonce: ownNonce };
  return handshake.role === "inviter"
    ? advanceInviter(deps, handshake, peer, own)
    : advanceAcceptor(deps, handshake, peer, own);
}
