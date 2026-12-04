import {
  base64urlEncode,
  encodeDevicePublicKeys,
  generateDeviceKeys,
  generatePairNonce,
  type Sodium,
} from "@parapka/crypto";
import { beforeAll, describe, expect, it } from "vitest";

import { createMemoryDatabase } from "../data/memory-database";
import { createIdentity } from "../identity/identity";
import { RelayError } from "../net/relay-error";
import { createMemoryKeyStore } from "../platform/memory-key-store";
import { createWebSodium } from "../platform/web-sodium";
import { createPairRepository } from "./pair-repository";
import { SafetyCodeEnded, SafetyCodePending } from "./safety-code";
import { safetyCodeLoader } from "./wiring";

let sodium: Sodium;

beforeAll(async () => {
  sodium = await createWebSodium();
});

type Inviter = "ready" | "waiting" | "expired" | "offline" | "garbage";

function inviterNonce(sodium: Sodium, mode: Inviter) {
  switch (mode) {
    case "ready":
      return Promise.resolve({
        nonce: base64urlEncode(generatePairNonce(sodium)),
      });
    case "garbage":
      return Promise.resolve({ nonce: "AA" });
    case "waiting":
      return Promise.reject(new RelayError("notFound"));
    case "expired":
      return Promise.reject(new RelayError("expired"));
    case "offline":
      return Promise.reject(new RelayError("network"));
  }
}

async function setup(mode: Inviter) {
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
  const peerKeys = generateDeviceKeys(sodium);
  const peer = encodeDevicePublicKeys({
    signing: peerKeys.signing.publicKey,
    agreement: peerKeys.agreement.publicKey,
  });
  const save = (extra: { safetyCode?: string; handshake?: boolean }) =>
    pairs.savePending(
      {
        pairMailboxId: "mailbox",
        deviceId: null,
        signingPublicKey: peer.signing,
        agreementPublicKey: peer.agreement,
        ...(extra.safetyCode ? { safetyCode: extra.safetyCode } : {}),
        ...(extra.handshake
          ? {
              handshake: {
                invitationId: "aW52",
                role: "acceptor" as const,
                ownNonce: base64urlEncode(generatePairNonce(sodium)),
              },
            }
          : {}),
      },
      { sendKey: new Uint8Array(32), receiveKey: new Uint8Array(32) },
    );
  const unused = () => Promise.reject(new Error("not used"));
  const relay = {
    fetchInvitationKeys: unused,
    putInviterNonce: unused,
    getAcceptorNonce: unused,
    getInviterNonce: () => inviterNonce(sodium, mode),
    putAcceptorNonce: () => Promise.resolve(),
  };
  const load = safetyCodeLoader({ sodium, relay, identity, pairs });
  return { load, pairs, save };
}

describe("safetyCodeLoader", () => {
  it("returns the saved safety code", async () => {
    const c = await setup("waiting");
    await c.save({ safetyCode: "123456" });
    expect(await c.load()).toBe("123456");
  });

  it("takes one step and saves the code when it is ready", async () => {
    const c = await setup("ready");
    await c.save({ handshake: true });
    const code = await c.load();
    expect(code).toMatch(/^\d{6}$/);
    const pair = await c.pairs.current();
    expect(pair?.safetyCode).toBe(code);
    expect(pair?.handshake).toBeUndefined();
  });

  it.each(["waiting", "offline"] as const)(
    "is pending while the exchange is %s",
    async (mode) => {
      const c = await setup(mode);
      await c.save({ handshake: true });
      await expect(c.load()).rejects.toBeInstanceOf(SafetyCodePending);
      expect((await c.pairs.current())?.handshake).toBeDefined();
    },
  );

  it.each([
    ["expired", "expired"],
    ["garbage", "invalid"],
  ] as const)(
    "removes the pair when the exchange is %s",
    async (mode, reason) => {
      const c = await setup(mode);
      await c.save({ handshake: true });
      const error = await c.load().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(SafetyCodeEnded);
      expect((error as SafetyCodeEnded).reason).toBe(reason);
      expect(await c.pairs.current()).toBeNull();
    },
  );

  it("fails without a pair", async () => {
    const c = await setup("ready");
    await expect(c.load()).rejects.toThrow("no pair");
  });

  it("removes a pair without a code and without a handshake", async () => {
    const c = await setup("ready");
    await c.save({});
    await expect(c.load()).rejects.toBeInstanceOf(SafetyCodeEnded);
    expect(await c.pairs.current()).toBeNull();
  });
});
