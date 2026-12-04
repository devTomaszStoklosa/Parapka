import {
  base64urlDecode,
  base64urlEncode,
  commitAcceptor,
  computeSafetyCodeV2,
  decodeInvitation,
  encryptAcceptorKeys,
  generateDeviceKeys,
  generatePairNonce,
  type DevicePublicKeys,
  type Sodium,
} from "@parapka/crypto";
import { beforeAll, describe, expect, it } from "vitest";

import { createMemoryDatabase } from "../data/memory-database";
import { createIdentity } from "../identity/identity";
import { RelayError, type RelayErrorKind } from "../net/relay-error";
import { createMemoryKeyStore } from "../platform/memory-key-store";
import { createWebSodium } from "../platform/web-sodium";
import { createInviter, type InviterDeps } from "./inviter";
import { parseInvitationLink } from "./invitation-link";
import { createPairRepository } from "./pair-repository";

const HOUR = 3_600_000;
const NOW = 1_000_000_000_000;

let sodium: Sodium;

beforeAll(async () => {
  sodium = await createWebSodium();
});

async function setup() {
  const keyStore = createMemoryKeyStore();
  const database = createMemoryDatabase();
  const identity = createIdentity({
    sodium,
    keyStore,
    database,
    relay: () => ({ registerDevice: () => Promise.resolve({ deviceId: "a" }) }),
  });
  await identity.init();
  const pairs = createPairRepository(database, keyStore);
  const state = {
    now: NOW,
    calls: 0,
    failure: null as RelayErrorKind | null,
    encryptedKeys: "",
    commit: undefined as string | undefined,
    keyFetches: 0,
    acceptorNonce: null as string | null,
    inviterNonce: "",
  };
  const relay: InviterDeps["relay"] = {
    createInvitation: () => {
      state.calls += 1;
      if (state.failure) {
        return Promise.reject(new RelayError(state.failure));
      }
      return Promise.resolve({
        invitationId: "aW52",
        expiresAt: new Date(NOW + 24 * HOUR).toISOString(),
      });
    },
    putInviterNonce: (_id, nonce) => {
      state.inviterNonce = nonce;
      return Promise.resolve();
    },
    getAcceptorNonce: () =>
      state.failure
        ? Promise.reject(new RelayError(state.failure))
        : state.acceptorNonce === null
          ? Promise.reject(new RelayError("notFound"))
          : Promise.resolve({ nonce: state.acceptorNonce }),
    getInviterNonce: () => Promise.reject(new Error("not used")),
    putAcceptorNonce: () => Promise.reject(new Error("not used")),
    fetchInvitationKeys: () => {
      state.calls += 1;
      state.keyFetches += 1;
      if (state.failure) {
        return Promise.reject(new RelayError(state.failure));
      }
      return Promise.resolve({
        encryptedKeys: state.encryptedKeys,
        acceptedByDeviceId: "b",
        pairMailboxId: "mailbox",
        ...(state.commit === undefined ? {} : { commit: state.commit }),
      });
    },
  };
  const inviter = createInviter({
    sodium,
    relay,
    identity,
    pairs,
    clock: { nowMs: () => state.now },
    appUrl: "https://app.example",
  });
  return { inviter, identity, pairs, keyStore, state };
}

type Context = Awaited<ReturnType<typeof setup>>;

/** Plays B: encrypts its keys for the invitation in `link` and commits to its nonce. */
function acceptAsB(context: Context, link: string) {
  const text = parseInvitationLink(link) as string;
  const invitation = decodeInvitation(text);
  const b = generateDeviceKeys(sodium);
  const keys: DevicePublicKeys = {
    signing: b.signing.publicKey,
    agreement: b.agreement.publicKey,
  };
  const encrypted = encryptAcceptorKeys(
    sodium,
    invitation.secret,
    invitation.invitationId,
    keys,
  );
  const nonce = generatePairNonce(sodium);
  const { state } = context;
  state.encryptedKeys = `${base64urlEncode(encrypted.nonce)}.${base64urlEncode(encrypted.ciphertext)}`;
  state.commit = base64urlEncode(commitAcceptor(sodium, keys, nonce));
  state.acceptorNonce = base64urlEncode(nonce);
  return { keys, nonce };
}

async function created(context: Context) {
  const result = await context.inviter.create();
  if (result.status !== "created") throw new Error("not created");
  return result;
}

describe("Inviter", () => {
  it("creates an invitation with a link and 24 h of validity", async () => {
    const context = await setup();
    const result = await created(context);
    expect(result.invitationId).toBe("aW52");
    expect(result.expiresAt).toBe(NOW + 24 * HOUR);
    const text = parseInvitationLink(result.link) as string;
    expect(decodeInvitation(text).invitationId).toBe("aW52");
  });

  it("waits while B has not accepted", async () => {
    const context = await setup();
    await created(context);
    context.state.failure = "notFound";
    expect(await context.inviter.poll()).toEqual({ status: "waiting" });
  });

  it("saves the pair with the handshake and returns the version 2 code", async () => {
    const context = await setup();
    const { link } = await created(context);
    const b = acceptAsB(context, link);
    const result = await context.inviter.poll();
    const own = (await context.identity.publicKeys()) as DevicePublicKeys;
    const code = computeSafetyCodeV2(
      sodium,
      { keys: own, nonce: base64urlDecode(context.state.inviterNonce) },
      b,
    );
    expect(result).toEqual({ status: "accepted", safetyCode: code });
    const pair = await context.pairs.current();
    expect(pair).toMatchObject({
      state: "pending-confirmation",
      pairMailboxId: "mailbox",
      deviceId: "b",
      safetyCode: code,
    });
    expect(pair?.handshake).toBeUndefined();
    expect(await context.pairs.activePair()).toBeNull();
    await context.inviter.reject();
    expect(await context.pairs.current()).toBeNull();
    expect(await context.keyStore.get("pair/send")).toBeNull();
    expect(await context.keyStore.get("pair/receive")).toBeNull();
  });

  it("waits without saving a pair while B has no commitment", async () => {
    const context = await setup();
    const { link } = await created(context);
    acceptAsB(context, link);
    context.state.commit = undefined;
    expect(await context.inviter.poll()).toEqual({ status: "waiting" });
    expect(await context.pairs.current()).toBeNull();
  });

  it("continues the exchange in the next poll without fetching the keys again", async () => {
    const context = await setup();
    const { link } = await created(context);
    const b = acceptAsB(context, link);
    context.state.acceptorNonce = null;
    expect(await context.inviter.poll()).toEqual({ status: "waiting" });
    const handshake = (await context.pairs.current())?.handshake;
    expect(handshake).toMatchObject({
      role: "inviter",
      commit: context.state.commit,
    });
    expect(context.state.keyFetches).toBe(1);
    context.state.acceptorNonce = base64urlEncode(b.nonce);
    expect((await context.inviter.poll()).status).toBe("accepted");
    expect(context.state.keyFetches).toBe(1);
  });

  it("removes the pair when the commitment does not match", async () => {
    const context = await setup();
    const { link } = await created(context);
    acceptAsB(context, link);
    context.state.acceptorNonce = base64urlEncode(generatePairNonce(sodium));
    expect(await context.inviter.poll()).toEqual({ status: "invalid" });
    expect(await context.pairs.current()).toBeNull();
  });

  it("removes the pair when the invitation expires during the exchange", async () => {
    const context = await setup();
    const { link } = await created(context);
    acceptAsB(context, link);
    context.state.acceptorNonce = null;
    await context.inviter.poll();
    context.state.failure = "expired";
    expect(await context.inviter.poll()).toEqual({ status: "expired" });
    expect(await context.pairs.current()).toBeNull();
  });

  it("confirms the pair", async () => {
    const context = await setup();
    const { link } = await created(context);
    acceptAsB(context, link);
    await context.inviter.poll();
    await context.inviter.confirm();
    expect((await context.pairs.activePair())?.state).toBe("confirmed");
  });

  it.each(["pending-confirmation", "confirmed"] as const)(
    "does not ask the relay when a %s pair exists",
    async (state) => {
      const context = await setup();
      await context.pairs.savePending(
        {
          pairMailboxId: "m",
          deviceId: "b",
          signingPublicKey: "s",
          agreementPublicKey: "a",
        },
        { sendKey: new Uint8Array(32), receiveKey: new Uint8Array(32) },
      );
      if (state === "confirmed") await context.pairs.confirm();
      expect(await context.inviter.create()).toEqual({
        status: "already-paired",
      });
      expect(context.state.calls).toBe(0);
    },
  );

  it("expires on 410", async () => {
    const context = await setup();
    await created(context);
    context.state.failure = "expired";
    expect(await context.inviter.poll()).toEqual({ status: "expired" });
  });

  it("expires after 24 h without asking the relay", async () => {
    const context = await setup();
    await created(context);
    const calls = context.state.calls;
    context.state.now = NOW + 24 * HOUR + 1;
    expect(await context.inviter.poll()).toEqual({ status: "expired" });
    expect(context.state.calls).toBe(calls);
  });

  it("expires when there is no invitation", async () => {
    const { inviter } = await setup();
    expect(await inviter.poll()).toEqual({ status: "expired" });
  });

  it("reports offline on create and on poll", async () => {
    const context = await setup();
    context.state.failure = "network";
    expect(await context.inviter.create()).toEqual({ status: "offline" });
    context.state.failure = null;
    await created(context);
    context.state.failure = "network";
    expect(await context.inviter.poll()).toEqual({ status: "offline" });
  });

  it("fails when the device keys are gone", async () => {
    const context = await setup();
    const { link } = await created(context);
    acceptAsB(context, link);
    await context.identity.clear();
    await expect(context.inviter.poll()).rejects.toThrow("no keys");
    await expect(context.inviter.create()).rejects.toThrow("no keys");
  });

  it("rethrows other relay errors", async () => {
    const context = await setup();
    await created(context);
    context.state.failure = "server";
    await expect(context.inviter.poll()).rejects.toThrow("relay error");
    await expect(context.inviter.create()).rejects.toThrow("relay error");
  });

  it.each([
    ["a missing dot", "abc"],
    ["bad base64url", "!!!.???"],
    [
      "a wrong secret",
      "AAAA.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    ],
  ])("returns invalid for %s", async (_name, encryptedKeys) => {
    const context = await setup();
    await created(context);
    context.state.encryptedKeys = encryptedKeys;
    context.state.commit = base64urlEncode(new Uint8Array(32));
    expect(await context.inviter.poll()).toEqual({ status: "invalid" });
    expect(await context.pairs.current()).toBeNull();
  });
});
