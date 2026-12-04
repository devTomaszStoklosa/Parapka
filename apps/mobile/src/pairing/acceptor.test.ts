import {
  base64urlDecode,
  base64urlEncode,
  commitAcceptor,
  computeSafetyCodeV2,
  decryptAcceptorKeys,
  encodeInvitation,
  generateDeviceKeys,
  generateInvitationSecret,
  generatePairNonce,
  type DevicePublicKeys,
  type Sodium,
} from "@parapka/crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { createMemoryDatabase } from "../data/memory-database";
import { createIdentity } from "../identity/identity";
import { RelayError, type RelayErrorKind } from "../net/relay-error";
import { createMemoryKeyStore } from "../platform/memory-key-store";
import { createWebSodium } from "../platform/web-sodium";
import {
  ACCEPT_POLL_MS,
  ACCEPT_WAIT_MS,
  createAcceptor,
  type AcceptorDeps,
} from "./acceptor";
import { invitationLink } from "./invitation-link";
import { createPairRepository } from "./pair-repository";

let sodium: Sodium;

beforeAll(async () => {
  sodium = await createWebSodium();
});

const inviterKeys = (): DevicePublicKeys => {
  const keys = generateDeviceKeys(sodium);
  return {
    signing: keys.signing.publicKey,
    agreement: keys.agreement.publicKey,
  };
};

async function setup(realSleep = false) {
  const keyStore = createMemoryKeyStore();
  const database = createMemoryDatabase();
  const identity = createIdentity({
    sodium,
    keyStore,
    database,
    relay: () => ({ registerDevice: () => Promise.resolve({ deviceId: "b" }) }),
  });
  await identity.init();
  const pairs = createPairRepository(database, keyStore);
  const secret = generateInvitationSecret(sodium);
  const publicKeys = inviterKeys();
  const text = encodeInvitation({
    invitationId: "aW52",
    publicKeys,
    secret,
  });
  const state = {
    calls: 0,
    failure: null as RelayErrorKind | null,
    nonceFailure: null as RelayErrorKind | null,
    inviterNonce: generatePairNonce(sodium) as Uint8Array | null,
    sent: "",
    commit: "",
    acceptorNonce: "",
    now: 0,
    sleeps: [] as number[],
    onSleep: () => {},
  };
  const relay: AcceptorDeps["relay"] = {
    acceptInvitation: (_id, encryptedKeys, commit) => {
      state.calls += 1;
      state.sent = encryptedKeys;
      state.commit = commit ?? "";
      if (state.failure) return Promise.reject(new RelayError(state.failure));
      return Promise.resolve({ pairId: "pair", pairMailboxId: "mailbox" });
    },
    getInviterNonce: () => {
      if (state.nonceFailure) {
        return Promise.reject(new RelayError(state.nonceFailure));
      }
      return state.inviterNonce
        ? Promise.resolve({ nonce: base64urlEncode(state.inviterNonce) })
        : Promise.reject(new RelayError("notFound"));
    },
    putAcceptorNonce: (_id, nonce) => {
      state.acceptorNonce = nonce;
      return Promise.resolve();
    },
    fetchInvitationKeys: () => Promise.reject(new Error("not used")),
    putInviterNonce: () => Promise.reject(new Error("not used")),
    getAcceptorNonce: () => Promise.reject(new Error("not used")),
  };
  const sleep = (ms: number) => {
    state.sleeps.push(ms);
    state.now += ms;
    state.onSleep();
    return Promise.resolve();
  };
  const acceptor = createAcceptor({
    sodium,
    relay,
    identity,
    pairs,
    clock: { nowMs: () => state.now },
    ...(realSleep ? {} : { sleep }),
  });
  return {
    acceptor,
    identity,
    pairs,
    keyStore,
    state,
    secret,
    text,
    publicKeys,
  };
}

describe("Acceptor", () => {
  it("accepts a full link and saves a pending pair", async () => {
    const c = await setup();
    const result = await c.acceptor.accept(
      invitationLink("https://app.example", c.text),
    );
    expect(result.status).toBe("accepted");
    expect(await c.pairs.current()).toMatchObject({
      state: "pending-confirmation",
      pairMailboxId: "mailbox",
      deviceId: null,
    });
    expect(await c.pairs.keys()).not.toBeNull();
  });

  it("returns the version 2 code, sends the commitment and ends the handshake", async () => {
    const c = await setup();
    const nonceA = c.state.inviterNonce as Uint8Array;
    const own = (await c.identity.publicKeys()) as DevicePublicKeys;
    const result = await c.acceptor.accept(c.text);
    const nonceB = base64urlDecode(c.state.acceptorNonce);
    const code = computeSafetyCodeV2(
      sodium,
      { keys: c.publicKeys, nonce: nonceA },
      { keys: own, nonce: nonceB },
    );
    expect(result).toEqual({ status: "accepted", safetyCode: code });
    expect(c.state.commit).toBe(
      base64urlEncode(commitAcceptor(sodium, own, nonceB)),
    );
    const pair = await c.pairs.current();
    expect(pair?.safetyCode).toBe(code);
    expect(pair?.handshake).toBeUndefined();
  });

  it("keeps the handshake while it waits for the inviter", async () => {
    const c = await setup();
    c.state.inviterNonce = null;
    let seen: unknown = null;
    c.state.onSleep = () => {
      void c.pairs.current().then((pair) => (seen ??= pair?.handshake));
      c.state.inviterNonce = generatePairNonce(sodium);
    };
    await c.acceptor.accept(c.text);
    expect(c.state.sleeps).toEqual([ACCEPT_POLL_MS]);
    expect(seen).toMatchObject({ invitationId: "aW52", role: "acceptor" });
  });

  it("waits with a timer by default", async () => {
    vi.useFakeTimers();
    try {
      const c = await setup(true);
      c.state.inviterNonce = null;
      const pending = c.acceptor.accept(c.text);
      await vi.advanceTimersByTimeAsync(ACCEPT_POLL_MS);
      c.state.inviterNonce = generatePairNonce(sodium);
      await vi.advanceTimersByTimeAsync(ACCEPT_POLL_MS);
      expect((await pending).status).toBe("accepted");
    } finally {
      vi.useRealTimers();
    }
  });

  it("times out after ACCEPT_WAIT_MS and keeps the pair", async () => {
    const c = await setup();
    c.state.inviterNonce = null;
    expect(await c.acceptor.accept(c.text)).toEqual({ status: "timeout" });
    expect(c.state.now).toBeGreaterThan(ACCEPT_WAIT_MS);
    expect((await c.pairs.current())?.handshake?.role).toBe("acceptor");
  });

  it("removes the pair when the answer of the inviter is invalid", async () => {
    const c = await setup();
    c.state.inviterNonce = new Uint8Array(5);
    expect(await c.acceptor.accept(c.text)).toEqual({ status: "peer-invalid" });
    expect(await c.pairs.current()).toBeNull();
  });

  it("removes the pair when the invitation expires during the wait", async () => {
    const c = await setup();
    c.state.nonceFailure = "expired";
    expect(await c.acceptor.accept(c.text)).toEqual({ status: "expired" });
    expect(await c.pairs.current()).toBeNull();
  });

  it("keeps the pair when the network is lost during the wait", async () => {
    const c = await setup();
    c.state.nonceFailure = "network";
    expect(await c.acceptor.accept(c.text)).toEqual({ status: "offline" });
    expect(await c.pairs.current()).not.toBeNull();
  });

  it("sends keys as nonce.ciphertext that the secret decrypts", async () => {
    const c = await setup();
    await c.acceptor.accept(c.text);
    const parts = c.state.sent.split(".");
    expect(parts).toHaveLength(2);
    const own = await c.identity.publicKeys();
    const keys = decryptAcceptorKeys(sodium, c.secret, "aW52", {
      nonce: base64urlDecode(parts[0] as string),
      ciphertext: base64urlDecode(parts[1] as string),
    });
    expect(keys).toEqual(own);
  });

  it("confirms and rejects the pair", async () => {
    const c = await setup();
    await c.acceptor.accept(c.text);
    await c.acceptor.confirm();
    expect((await c.pairs.activePair())?.state).toBe("confirmed");
    await c.acceptor.reject();
    expect(await c.pairs.current()).toBeNull();
    expect(await c.keyStore.get("pair/send")).toBeNull();
  });

  it.each(["garbage", "", "v2.a.b.c.d"])(
    "returns invalid for %j without a request",
    async (input) => {
      const c = await setup();
      expect(await c.acceptor.accept(input)).toEqual({ status: "invalid" });
      expect(c.state.calls).toBe(0);
    },
  );

  it("returns already-paired without a request", async () => {
    const c = await setup();
    await c.acceptor.accept(c.text);
    c.state.calls = 0;
    expect(await c.acceptor.accept(c.text)).toEqual({
      status: "already-paired",
    });
    expect(c.state.calls).toBe(0);
  });

  it.each([
    ["expired", "expired"],
    ["conflict", "inviter-paired"],
    ["network", "offline"],
    ["notFound", "invalid"],
    ["invalid", "invalid"],
  ] as const)("maps relay %s to %s and saves no pair", async (kind, status) => {
    const c = await setup();
    c.state.failure = kind;
    expect(await c.acceptor.accept(c.text)).toEqual({ status });
    expect(await c.pairs.current()).toBeNull();
  });

  it("rethrows unexpected relay errors", async () => {
    const c = await setup();
    c.state.failure = "server";
    await expect(c.acceptor.accept(c.text)).rejects.toBeInstanceOf(RelayError);
  });
});
