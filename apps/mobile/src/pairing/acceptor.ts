import {
  base64urlEncode,
  commitAcceptor,
  decodeInvitation,
  derivePairKeys,
  encodeDevicePublicKeys,
  encryptAcceptorKeys,
  generatePairNonce,
  type DevicePublicKeys,
  type InvitationPayload,
  type Sodium,
} from "@parapka/crypto";

import type { Clock } from "@parapka/domain";

import type { Identity } from "../identity/identity";
import type { RelayClient } from "../net/relay-client";
import { RelayError } from "../net/relay-error";
import { advanceHandshake, type HandshakeDeps } from "./handshake";
import { parseInvitationLink } from "./invitation-link";
import type { Handshake, PairRepository } from "./pair-repository";

/** How often B asks for the nonce of A, and how long it waits for it. */
export const ACCEPT_POLL_MS = 2_000;
export const ACCEPT_WAIT_MS = 120_000;

export interface AcceptorDeps {
  readonly sodium: Sodium;
  readonly relay: Pick<RelayClient, "acceptInvitation"> &
    HandshakeDeps["relay"];
  readonly identity: Identity;
  readonly pairs: PairRepository;
  readonly clock: Clock;
  /** Waits the given time; `setTimeout` by default. */
  readonly sleep?: (ms: number) => Promise<void>;
}

export type AcceptResult =
  | { readonly status: "accepted"; readonly safetyCode: string }
  /** The text is not an invitation, or its version is unknown. */
  | { readonly status: "invalid" }
  /** A person with any pair cannot accept (FR-PAIR-09). */
  | { readonly status: "already-paired" }
  /** The invitation is past its 24 h (FR-PAIR-01). */
  | { readonly status: "expired" }
  /** A is already paired with someone else. */
  | { readonly status: "inviter-paired" }
  | { readonly status: "offline" }
  /** A did not answer in time; the pair stays with its handshake and can resume. */
  | { readonly status: "timeout" }
  /** The answer of A does not match; the pair is removed. */
  | { readonly status: "peer-invalid" };

export interface Acceptor {
  /** Takes a full link or only the invitation text. */
  accept(linkOrText: string): Promise<AcceptResult>;
  /** After the codes match on both phones. */
  confirm(): Promise<void>;
  /** The codes differ: removes the pair and its keys. */
  reject(): Promise<void>;
}

function decode(linkOrText: string): InvitationPayload | null {
  try {
    return decodeInvitation(parseInvitationLink(linkOrText) ?? linkOrText);
  } catch {
    return null;
  }
}

/** Maps the failures the screens handle; anything else is a bug and goes on. */
function acceptFailure(error: unknown): AcceptResult {
  if (error instanceof RelayError) {
    if (error.kind === "expired") return { status: "expired" };
    if (error.kind === "conflict") return { status: "inviter-paired" };
    if (error.kind === "network") return { status: "offline" };
    if (error.kind === "notFound" || error.kind === "invalid") {
      return { status: "invalid" };
    }
  }
  throw error;
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Runs the exchange until A answers, the wait ends or the exchange fails. */
async function awaitInviter(
  deps: AcceptorDeps,
  handshake: Handshake,
  peer: DevicePublicKeys,
): Promise<AcceptResult> {
  const { clock, pairs } = deps;
  const sleep = deps.sleep ?? defaultSleep;
  const started = clock.nowMs();
  for (;;) {
    const step = await advanceHandshake(deps, handshake, peer);
    if (step.status === "ready") {
      await pairs.completeHandshake(step.safetyCode);
      return { status: "accepted", safetyCode: step.safetyCode };
    }
    if (step.status === "offline") return { status: "offline" };
    if (step.status === "invalid" || step.status === "expired") {
      await pairs.remove();
      return { status: step.status === "invalid" ? "peer-invalid" : "expired" };
    }
    if (clock.nowMs() - started > ACCEPT_WAIT_MS) return { status: "timeout" };
    await sleep(ACCEPT_POLL_MS);
  }
}

async function accept(
  deps: AcceptorDeps,
  invitation: InvitationPayload,
): Promise<AcceptResult> {
  const { sodium, relay, identity, pairs } = deps;
  const own = await identity.publicKeys();
  const agreement = await identity.agreementKeyPair();
  if (!own || !agreement) throw new Error("The device has no keys");
  const encrypted = encryptAcceptorKeys(
    sodium,
    invitation.secret,
    invitation.invitationId,
    own,
  );
  const nonce = generatePairNonce(sodium);
  const commit = base64urlEncode(commitAcceptor(sodium, own, nonce));
  let pairMailboxId: string;
  try {
    ({ pairMailboxId } = await relay.acceptInvitation(
      invitation.invitationId,
      `${base64urlEncode(encrypted.nonce)}.${base64urlEncode(encrypted.ciphertext)}`,
      commit,
    ));
  } catch (error) {
    return acceptFailure(error);
  }
  const keys = derivePairKeys(
    sodium,
    "acceptor",
    agreement,
    invitation.publicKeys.agreement,
  );
  const text = encodeDevicePublicKeys(invitation.publicKeys);
  const handshake: Handshake = {
    invitationId: invitation.invitationId,
    role: "acceptor",
    ownNonce: base64urlEncode(nonce),
  };
  await pairs.savePending(
    {
      pairMailboxId,
      // The invitation does not carry A's device id; sync fills it in (#110).
      deviceId: null,
      signingPublicKey: text.signing,
      agreementPublicKey: text.agreement,
      handshake,
    },
    keys,
  );
  return awaitInviter(deps, handshake, invitation.publicKeys);
}

export function createAcceptor(deps: AcceptorDeps): Acceptor {
  const { pairs } = deps;
  return {
    accept: async (linkOrText) => {
      if ((await pairs.current()) !== null) return { status: "already-paired" };
      const invitation = decode(linkOrText);
      if (!invitation) return { status: "invalid" };
      return accept(deps, invitation);
    },
    confirm: () => pairs.confirm(),
    reject: () => pairs.remove(),
  };
}
