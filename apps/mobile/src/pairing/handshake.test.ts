import {
  base64urlEncode,
  commitAcceptor,
  computeSafetyCodeV2,
  generateDeviceKeys,
  generatePairNonce,
  type DevicePublicKeys,
  type Sodium,
} from "@parapka/crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { RelayError, type RelayErrorKind } from "../net/relay-error";
import { createWebSodium } from "../platform/web-sodium";
import {
  advanceHandshake,
  type HandshakeDeps,
  type HandshakeResult,
} from "./handshake";
import type { Handshake } from "./pair-repository";

let sodium: Sodium;
let keysA: DevicePublicKeys;
let keysB: DevicePublicKeys;
let nonceA: Uint8Array;
let nonceB: Uint8Array;

function publicKeys(): DevicePublicKeys {
  const keys = generateDeviceKeys(sodium);
  return {
    signing: keys.signing.publicKey,
    agreement: keys.agreement.publicKey,
  };
}

beforeAll(async () => {
  sodium = await createWebSodium();
  keysA = publicKeys();
  keysB = publicKeys();
  nonceA = generatePairNonce(sodium);
  nonceB = generatePairNonce(sodium);
});

const text = base64urlEncode;

function fail(kind: RelayErrorKind): () => Promise<never> {
  return () => Promise.reject(new RelayError(kind));
}

/** A relay in memory that keeps the commitment of B and both nonces. */
function memoryRelay(commit: string | undefined) {
  const nonces = new Map<string, string>();
  const put = (role: string) => (_id: string, nonce: string) => {
    if (nonces.has(role)) return Promise.reject(new RelayError("conflict"));
    nonces.set(role, nonce);
    return Promise.resolve();
  };
  const get = (role: string) => () => {
    const nonce = nonces.get(role);
    return nonce === undefined
      ? Promise.reject(new RelayError("notFound"))
      : Promise.resolve({ nonce });
  };
  return {
    nonces,
    relay: {
      fetchInvitationKeys: vi.fn(() =>
        Promise.resolve({
          encryptedKeys: "x",
          acceptedByDeviceId: "b",
          pairMailboxId: "m",
          ...(commit === undefined ? {} : { commit }),
        }),
      ),
      putInviterNonce: vi.fn(put("inviter")),
      getInviterNonce: vi.fn(get("inviter")),
      putAcceptorNonce: vi.fn(put("acceptor")),
      getAcceptorNonce: vi.fn(get("acceptor")),
    },
  };
}

type Relay = HandshakeDeps["relay"];

function broken(relay: Relay, step: keyof Relay, kind: RelayErrorKind): Relay {
  return { ...relay, [step]: fail(kind) };
}

function deps(relay: Relay, own: DevicePublicKeys | null): HandshakeDeps {
  return {
    sodium,
    relay,
    identity: { publicKeys: () => Promise.resolve(own) },
  };
}

const validCommit = () => text(commitAcceptor(sodium, keysB, nonceB));

function handshake(role: Handshake["role"]): Handshake {
  return {
    invitationId: "inv",
    role,
    ownNonce: text(role === "inviter" ? nonceA : nonceB),
  };
}

const inviterRun = (relay: Relay, peer = keysB) =>
  advanceHandshake(deps(relay, keysA), handshake("inviter"), peer);
const acceptorRun = (relay: Relay, peer = keysA) =>
  advanceHandshake(deps(relay, keysB), handshake("acceptor"), peer);

describe("advanceHandshake", () => {
  it("gives both phones the same code", async () => {
    const { relay } = memoryRelay(validCommit());
    expect(await inviterRun(relay)).toEqual({ status: "waiting" });
    const acceptor = await acceptorRun(relay);
    const inviter = await inviterRun(relay);
    const expected = computeSafetyCodeV2(
      sodium,
      { keys: keysA, nonce: nonceA },
      { keys: keysB, nonce: nonceB },
    );
    expect(acceptor).toEqual({ status: "ready", safetyCode: expected });
    expect(inviter).toEqual({ status: "ready", safetyCode: expected });
  });

  it("is idempotent: a second pass ignores the conflict", async () => {
    const { relay } = memoryRelay(validCommit());
    await inviterRun(relay);
    await acceptorRun(relay);
    const first = await inviterRun(relay);
    expect(await inviterRun(relay)).toEqual(first);
    expect(await acceptorRun(relay)).toMatchObject({ status: "ready" });
  });

  it("waits for the other nonce on both sides", async () => {
    const acceptorSide = memoryRelay(validCommit()).relay;
    expect(await acceptorRun(acceptorSide)).toEqual({ status: "waiting" });
    expect(acceptorSide.putAcceptorNonce).not.toHaveBeenCalled();
    const inviterSide = memoryRelay(validCommit()).relay;
    expect(await inviterRun(inviterSide)).toEqual({ status: "waiting" });
  });

  it("waits while the commitment is not on the relay", async () => {
    const { relay } = memoryRelay(validCommit());
    relay.fetchInvitationKeys = vi.fn(fail("notFound"));
    expect(await inviterRun(relay)).toEqual({ status: "waiting" });
    expect(relay.putInviterNonce).not.toHaveBeenCalled();
  });

  it.each<[RelayErrorKind, HandshakeResult]>([
    ["expired", { status: "expired" }],
    ["network", { status: "offline" }],
  ])("maps %s at every step", async (kind, result) => {
    const inviterSteps = [
      "fetchInvitationKeys",
      "putInviterNonce",
      "getAcceptorNonce",
    ] as const;
    for (const step of inviterSteps) {
      const { relay } = memoryRelay(validCommit());
      expect(await inviterRun(broken(relay, step, kind))).toEqual(result);
    }
    for (const step of ["getInviterNonce", "putAcceptorNonce"] as const) {
      const { relay } = memoryRelay(validCommit());
      await inviterRun(relay);
      expect(await acceptorRun(broken(relay, step, kind))).toEqual(result);
    }
  });

  it("does not reveal the nonce without a valid commitment", async () => {
    for (const commit of [undefined, "", text(new Uint8Array(31)), "!!"]) {
      const { relay } = memoryRelay(commit);
      expect(await inviterRun(relay)).toEqual({ status: "invalid" });
      expect(relay.putInviterNonce).not.toHaveBeenCalled();
    }
  });

  it("rejects a nonce of the wrong length or form", async () => {
    for (const nonce of [text(new Uint8Array(31)), "a+b", ""]) {
      const { relay, nonces } = memoryRelay(validCommit());
      nonces.set("acceptor", nonce);
      expect(await inviterRun(relay)).toEqual({ status: "invalid" });
      nonces.set("inviter", nonce);
      expect(await acceptorRun(relay)).toEqual({ status: "invalid" });
    }
  });

  it("rejects a commitment that does not match the revealed values", async () => {
    const changed = Uint8Array.from(nonceB);
    changed[0] = (changed[0] as number) ^ 1;
    const wrongNonce = memoryRelay(validCommit());
    wrongNonce.nonces.set("acceptor", text(changed));
    expect(await inviterRun(wrongNonce.relay)).toEqual({ status: "invalid" });
    const wrongKeys = memoryRelay(validCommit());
    wrongKeys.nonces.set("acceptor", text(nonceB));
    expect(await inviterRun(wrongKeys.relay, publicKeys())).toEqual({
      status: "invalid",
    });
  });

  it("passes other relay errors on", async () => {
    const { relay } = memoryRelay(validCommit());
    relay.fetchInvitationKeys = vi.fn(fail("forbidden"));
    await expect(inviterRun(relay)).rejects.toMatchObject({
      kind: "forbidden",
    });
    const second = memoryRelay(validCommit()).relay;
    second.getInviterNonce = vi.fn(() => Promise.reject(new Error("boom")));
    await expect(acceptorRun(second)).rejects.toThrow("boom");
  });

  it("throws without own keys or with a broken own nonce", async () => {
    const { relay } = memoryRelay(validCommit());
    await expect(
      advanceHandshake(deps(relay, null), handshake("inviter"), keysB),
    ).rejects.toThrow("The device has no keys");
    await expect(
      advanceHandshake(
        deps(relay, keysA),
        { ...handshake("inviter"), ownNonce: "short" },
        keysB,
      ),
    ).rejects.toThrow("The own nonce is malformed");
  });
});
