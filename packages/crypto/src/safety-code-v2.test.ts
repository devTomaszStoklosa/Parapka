import { beforeAll, describe, expect, it } from "vitest";
import { generateDeviceKeys } from "./device-keys.js";
import type { DevicePublicKeys } from "./device-keys.js";
import { generatePairNonce } from "./pair-commit.js";
import { computeSafetyCode } from "./safety-code.js";
import { computeSafetyCodeV2 } from "./safety-code-v2.js";
import type { PairParty } from "./safety-code-v2.js";
import { createTestSodium } from "./sodium-test.js";
import type { Sodium } from "./sodium.js";

let sodium: Sodium;

beforeAll(async () => {
  sodium = await createTestSodium();
});

function fixedKeys(seed: number): DevicePublicKeys {
  return {
    signing: Uint8Array.from({ length: 32 }, (_, i) => (seed + i) % 256),
    agreement: Uint8Array.from(
      { length: 32 },
      (_, i) => (seed * 3 + i + 100) % 256,
    ),
  };
}

function fixedParty(seed: number): PairParty {
  return {
    keys: fixedKeys(seed),
    nonce: Uint8Array.from({ length: 32 }, (_, i) => (seed * 5 + i) % 256),
  };
}

function randomParty(): PairParty {
  const keys = generateDeviceKeys(sodium);
  return {
    keys: {
      signing: keys.signing.publicKey,
      agreement: keys.agreement.publicKey,
    },
    nonce: generatePairNonce(sodium),
  };
}

function flip(bytes: Uint8Array): Uint8Array {
  const copy = bytes.slice();
  copy[7] = (copy[7] as number) ^ 1;
  return copy;
}

describe("computeSafetyCodeV2", () => {
  it("matches a fixed test vector", () => {
    expect(computeSafetyCodeV2(sodium, fixedParty(1), fixedParty(2))).toBe(
      "466077",
    );
  });

  it("is the same on both phones and has 6 digits", () => {
    for (let i = 0; i < 20; i++) {
      const a = randomParty();
      const b = randomParty();
      const code = computeSafetyCodeV2(sodium, a, b);
      expect(code).toMatch(/^\d{6}$/);
      expect(computeSafetyCodeV2(sodium, { ...a }, { ...b })).toBe(code);
    }
  });

  it("changes when any key set or nonce changes", () => {
    for (let i = 0; i < 5; i++) {
      const a = randomParty();
      const b = randomParty();
      const base = computeSafetyCodeV2(sodium, a, b);
      const variants = [
        [{ ...a, keys: { ...a.keys, signing: flip(a.keys.signing) } }, b],
        [{ ...a, keys: { ...a.keys, agreement: flip(a.keys.agreement) } }, b],
        [a, { ...b, keys: { ...b.keys, signing: flip(b.keys.signing) } }],
        [a, { ...b, keys: { ...b.keys, agreement: flip(b.keys.agreement) } }],
        [{ ...a, nonce: flip(a.nonce) }, b],
        [a, { ...b, nonce: flip(b.nonce) }],
      ] as const;
      for (const [inviter, acceptor] of variants) {
        expect(computeSafetyCodeV2(sodium, inviter, acceptor)).not.toBe(base);
      }
    }
  });

  it("changes when the roles are swapped", () => {
    for (let i = 0; i < 5; i++) {
      const a = randomParty();
      const b = randomParty();
      expect(computeSafetyCodeV2(sodium, a, b)).not.toBe(
        computeSafetyCodeV2(sodium, b, a),
      );
    }
  });

  it("differs from version 1", () => {
    const a = fixedParty(1);
    const b = fixedParty(2);
    expect(computeSafetyCodeV2(sodium, a, b)).not.toBe(
      computeSafetyCode(sodium, a.keys, b.keys),
    );
  });

  it("rejects keys that are not 32 bytes", () => {
    for (const side of ["inviter", "acceptor"] as const) {
      for (const field of ["signing", "agreement"] as const) {
        const bad = fixedParty(3);
        const party = {
          ...bad,
          keys: { ...bad.keys, [field]: new Uint8Array(31) },
        };
        const [inviter, acceptor] =
          side === "inviter" ? [party, bad] : [bad, party];
        expect(() => computeSafetyCodeV2(sodium, inviter, acceptor)).toThrow(
          "Invalid key length",
        );
      }
    }
  });

  it("rejects nonces that are not 32 bytes", () => {
    const good = fixedParty(4);
    const bad = { ...good, nonce: new Uint8Array(33) };
    expect(() => computeSafetyCodeV2(sodium, bad, good)).toThrow(
      "Invalid nonce length",
    );
    expect(() => computeSafetyCodeV2(sodium, good, bad)).toThrow(
      "Invalid nonce length",
    );
  });
});
