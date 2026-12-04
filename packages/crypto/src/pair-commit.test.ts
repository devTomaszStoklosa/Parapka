import { beforeAll, describe, expect, it } from "vitest";
import { generateDeviceKeys } from "./device-keys.js";
import type { DevicePublicKeys } from "./device-keys.js";
import {
  PAIR_COMMIT_LENGTH,
  PAIR_NONCE_LENGTH,
  commitAcceptor,
  generatePairNonce,
  verifyAcceptorCommit,
} from "./pair-commit.js";
import { createTestSodium } from "./sodium-test.js";
import type { Sodium } from "./sodium.js";

let sodium: Sodium;

beforeAll(async () => {
  sodium = await createTestSodium();
});

function randomKeys(): DevicePublicKeys {
  const keys = generateDeviceKeys(sodium);
  return {
    signing: keys.signing.publicKey,
    agreement: keys.agreement.publicKey,
  };
}

function flip(bytes: Uint8Array, index: number): Uint8Array {
  const copy = bytes.slice();
  copy[index] = (copy[index] as number) ^ 1;
  return copy;
}

describe("generatePairNonce", () => {
  it("returns 32 fresh bytes", () => {
    const a = generatePairNonce(sodium);
    expect(a).toHaveLength(PAIR_NONCE_LENGTH);
    expect(generatePairNonce(sodium)).not.toEqual(a);
  });
});

describe("commitAcceptor", () => {
  it("is 32 bytes and deterministic", () => {
    const keys = randomKeys();
    const nonce = generatePairNonce(sodium);
    const commit = commitAcceptor(sodium, keys, nonce);
    expect(commit).toHaveLength(PAIR_COMMIT_LENGTH);
    expect(commitAcceptor(sodium, keys, nonce)).toEqual(commit);
  });

  it("rejects keys that are not 32 bytes", () => {
    const nonce = generatePairNonce(sodium);
    for (const field of ["signing", "agreement"] as const) {
      for (const length of [0, 31, 33]) {
        const bad = { ...randomKeys(), [field]: new Uint8Array(length) };
        expect(() => commitAcceptor(sodium, bad, nonce)).toThrow(
          "Invalid key length",
        );
      }
    }
  });

  it("rejects a nonce that is not 32 bytes", () => {
    for (const length of [0, 31, 33]) {
      expect(() =>
        commitAcceptor(sodium, randomKeys(), new Uint8Array(length)),
      ).toThrow("Invalid nonce length");
    }
  });
});

describe("verifyAcceptorCommit", () => {
  it("accepts matching data and rejects any changed byte", () => {
    for (let i = 0; i < 5; i++) {
      const keys = randomKeys();
      const nonce = generatePairNonce(sodium);
      const commit = commitAcceptor(sodium, keys, nonce);
      expect(verifyAcceptorCommit(sodium, commit, keys, nonce)).toBe(true);
      for (const index of [0, 31]) {
        const sign = { ...keys, signing: flip(keys.signing, index) };
        const agree = { ...keys, agreement: flip(keys.agreement, index) };
        expect(verifyAcceptorCommit(sodium, commit, sign, nonce)).toBe(false);
        expect(verifyAcceptorCommit(sodium, commit, agree, nonce)).toBe(false);
        expect(
          verifyAcceptorCommit(sodium, commit, keys, flip(nonce, index)),
        ).toBe(false);
        expect(
          verifyAcceptorCommit(sodium, flip(commit, index), keys, nonce),
        ).toBe(false);
      }
    }
  });

  it("returns false for a commit of the wrong length", () => {
    const keys = randomKeys();
    const nonce = generatePairNonce(sodium);
    const commit = commitAcceptor(sodium, keys, nonce);
    for (const bad of [
      commit.slice(1),
      new Uint8Array(33),
      new Uint8Array(0),
    ]) {
      expect(verifyAcceptorCommit(sodium, bad, keys, nonce)).toBe(false);
    }
  });
});
