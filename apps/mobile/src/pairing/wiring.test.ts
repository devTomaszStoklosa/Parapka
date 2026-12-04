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
import { safetyCodeLoader } from "./wiring";

let sodium: Sodium;

beforeAll(async () => {
  sodium = await createWebSodium();
});

async function setup(inviterNonceReady: boolean) {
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
    getInviterNonce: () =>
      inviterNonceReady
        ? Promise.resolve({ nonce: base64urlEncode(generatePairNonce(sodium)) })
        : Promise.reject(new RelayError("notFound")),
    putAcceptorNonce: () => Promise.resolve(),
  };
  const load = safetyCodeLoader({ sodium, relay, identity, pairs });
  return { load, pairs, save };
}

describe("safetyCodeLoader", () => {
  it("returns the saved safety code", async () => {
    const c = await setup(false);
    await c.save({ safetyCode: "123456" });
    expect(await c.load()).toBe("123456");
  });

  it("takes one step and saves the code when it is ready", async () => {
    const c = await setup(true);
    await c.save({ handshake: true });
    const code = await c.load();
    expect(code).toMatch(/^\d{6}$/);
    const pair = await c.pairs.current();
    expect(pair?.safetyCode).toBe(code);
    expect(pair?.handshake).toBeUndefined();
  });

  it("fails when the code is not ready", async () => {
    const c = await setup(false);
    await c.save({ handshake: true });
    await expect(c.load()).rejects.toThrow("The safety code is not ready");
    expect((await c.pairs.current())?.handshake).toBeDefined();
  });

  it("fails without a pair and without a handshake", async () => {
    const c = await setup(true);
    await expect(c.load()).rejects.toThrow("no pair");
    await c.save({});
    await expect(c.load()).rejects.toThrow("no safety code");
  });
});
