import { beforeAll, describe, expect, it } from "vitest";
import type { Sodium } from "./sodium.js";
import { createTestSodium } from "./sodium-test.js";

let sodium: Sodium;

beforeAll(async () => {
  sodium = await createTestSodium();
});

function hex(value: string): Uint8Array {
  return Uint8Array.from(value.match(/../g) ?? [], (byte) =>
    parseInt(byte, 16),
  );
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

// Test strings are ASCII.
type GlobRaw = (
  pattern: string,
  options: { query: string; import: string; eager: true },
) => Record<string, string>;

const text = (value: string) =>
  Uint8Array.from(value, (char) => char.charCodeAt(0));

// draft-irtf-cfrg-xchacha-03, Appendix A.3.1 (AEAD_XChaCha20_Poly1305 test vector).
const xchacha = {
  plaintext: text(
    "Ladies and Gentlemen of the class of '99: If I could offer you only one tip for the future, sunscreen would be it.",
  ),
  aad: hex("50515253c0c1c2c3c4c5c6c7"),
  key: hex("808182838485868788898a8b8c8d8e8f909192939495969798999a9b9c9d9e9f"),
  nonce: hex("404142434445464748494a4b4c4d4e4f5051525354555657"),
  ciphertext: hex(
    "bd6d179d3e83d43b9576579493c0e939572a1700252bfaccbed2902c21396cbb" +
      "731c7f1b0b4aa6440bf3a82f4eda7e39ae64c6708c54c216cb96b72e1213b452" +
      "2f8c9ba40db5d945b11b69b982c1bb9e3f3fac2bc369488f76b2383565d3fff9" +
      "21f9664c97637da9768812f615c68b13b52e",
  ),
  tag: hex("c0875924c1c7987947deafd8780acf49"),
};

describe("XChaCha20-Poly1305 IETF", () => {
  it("matches the draft-irtf-cfrg-xchacha-03 A.3.1 vector", () => {
    const encrypted = sodium.aeadEncrypt(
      xchacha.plaintext,
      xchacha.aad,
      xchacha.nonce,
      xchacha.key,
    );
    expect(toHex(encrypted)).toBe(
      toHex(xchacha.ciphertext) + toHex(xchacha.tag),
    );
  });

  it("decrypts the vector", () => {
    const sealed = new Uint8Array([...xchacha.ciphertext, ...xchacha.tag]);
    const decrypted = sodium.aeadDecrypt(
      sealed,
      xchacha.aad,
      xchacha.nonce,
      xchacha.key,
    );
    expect(decrypted).toEqual(xchacha.plaintext);
  });

  const sealed = () => new Uint8Array([...xchacha.ciphertext, ...xchacha.tag]);

  it("throws for a changed ciphertext", () => {
    const changed = sealed();
    changed[0] = (changed[0] ?? 0) ^ 1;
    expect(() =>
      sodium.aeadDecrypt(changed, xchacha.aad, xchacha.nonce, xchacha.key),
    ).toThrow();
  });

  it("throws for a changed nonce", () => {
    const nonce = xchacha.nonce.slice();
    nonce[0] = (nonce[0] ?? 0) ^ 1;
    expect(() =>
      sodium.aeadDecrypt(sealed(), xchacha.aad, nonce, xchacha.key),
    ).toThrow();
  });

  it("throws for changed additional data", () => {
    const aad = xchacha.aad.slice();
    aad[0] = (aad[0] ?? 0) ^ 1;
    expect(() =>
      sodium.aeadDecrypt(sealed(), aad, xchacha.nonce, xchacha.key),
    ).toThrow();
  });
});

describe("BLAKE2b", () => {
  it("matches RFC 7693 Appendix A (BLAKE2b-512 of 'abc')", () => {
    expect(toHex(sodium.hash(64, text("abc")))).toBe(
      "ba80a53f981c4d0d6a2797b69f12f6e94c212f14685ac4b74b12bb6fdbffa2d1" +
        "7d87c5392aab792dc252d5de4533cc9518d38aa8dbf1925ab92386edd4009923",
    );
  });

  // Official BLAKE2 known answer tests, blake2b-kat.txt (keyed variant):
  // key = 00 01 02 ... 3f, 64-byte output.
  const key = Uint8Array.from({ length: 64 }, (_, i) => i);

  it("matches the blake2b-kat.txt keyed vector for empty input", () => {
    expect(toHex(sodium.hash(64, new Uint8Array(0), key))).toBe(
      "10ebb67700b1868efb4417987acf4690ae9d972fb7a590c2f02871799aaa4786" +
        "b5e996e8f0f4eb981fc214b005f42d2ff4233499391653df7aefcbc13fc51568",
    );
  });

  it("matches the blake2b-kat.txt keyed vector for input 00", () => {
    expect(toHex(sodium.hash(64, hex("00"), key))).toBe(
      "961f6dd1e4dd30f63901690c512e78e4b45e4742ed197c3c5e45c549fd25f2e4" +
        "187b0bc9fe30492b16b0d0bc4ef9b0f34c7003fac09a5ef1532e69430234cebd",
    );
  });
});

describe("Ed25519 signatures", () => {
  it("accepts a valid signature", () => {
    const { publicKey, privateKey } = sodium.signKeyPair();
    const signature = sodium.sign(text("message"), privateKey);
    expect(sodium.verify(signature, text("message"), publicKey)).toBe(true);
  });

  it("rejects a changed message", () => {
    const { publicKey, privateKey } = sodium.signKeyPair();
    const signature = sodium.sign(text("message"), privateKey);
    expect(sodium.verify(signature, text("messagf"), publicKey)).toBe(false);
  });
});

describe("Ed25519 key pair from a seed", () => {
  const seed = Uint8Array.from({ length: 32 }, (_, i) => i);

  it("gives the same pair for the same seed", () => {
    const first = sodium.signKeyPairFromSeed(seed);
    const second = sodium.signKeyPairFromSeed(seed);
    expect(first.publicKey).toEqual(second.publicKey);
    expect(first.publicKey).toHaveLength(32);
    expect(first.privateKey).toHaveLength(64);
  });

  it("gives a pair that signs and verifies", () => {
    const { publicKey, privateKey } = sodium.signKeyPairFromSeed(seed);
    const signature = sodium.sign(text("message"), privateKey);
    expect(sodium.verify(signature, text("message"), publicKey)).toBe(true);
  });

  it("gives another key for another seed", () => {
    const other = Uint8Array.from(seed, (b) => b ^ 1);
    expect(sodium.signKeyPairFromSeed(other).publicKey).not.toEqual(
      sodium.signKeyPairFromSeed(seed).publicKey,
    );
  });

  it("throws for a seed of the wrong length", () => {
    expect(() => sodium.signKeyPairFromSeed(new Uint8Array(31))).toThrow();
  });
});

describe("crypto_kx", () => {
  it("gives the client and the server matching session keys", () => {
    const client = sodium.kxKeyPair();
    const server = sodium.kxKeyPair();
    const clientKeys = sodium.kxClientSessionKeys(
      client.publicKey,
      client.privateKey,
      server.publicKey,
    );
    const serverKeys = sodium.kxServerSessionKeys(
      server.publicKey,
      server.privateKey,
      client.publicKey,
    );
    expect(clientKeys.sharedRx).toEqual(serverKeys.sharedTx);
    expect(clientKeys.sharedTx).toEqual(serverKeys.sharedRx);
  });
});

describe("crypto_kdf_derive_from_key", () => {
  it("is deterministic and depends on the subkey id", () => {
    const key = sodium.randomBytes(32);
    const first = sodium.kdfDeriveFromKey(32, 1, "parapka1", key);
    expect(sodium.kdfDeriveFromKey(32, 1, "parapka1", key)).toEqual(first);
    expect(sodium.kdfDeriveFromKey(32, 2, "parapka1", key)).not.toEqual(first);
  });
});

describe("crypto_pwhash", () => {
  const salt = (fill: number) => new Uint8Array(16).fill(fill);
  const password = (value: string) =>
    Uint8Array.from(value, (char) => char.charCodeAt(0));

  it("is deterministic for the same password and salt", () => {
    const first = sodium.pwhash(32, password("123456"), salt(1));
    expect(first).toHaveLength(32);
    expect(sodium.pwhash(32, password("123456"), salt(1))).toEqual(first);
  });

  it("gives a different result for another salt or password", () => {
    const first = sodium.pwhash(32, password("123456"), salt(1));
    expect(sodium.pwhash(32, password("123456"), salt(2))).not.toEqual(first);
    expect(sodium.pwhash(32, password("123457"), salt(1))).not.toEqual(first);
  });
});

describe("randomBytes", () => {
  it("returns the requested length", () => {
    expect(sodium.randomBytes(24)).toHaveLength(24);
  });
});

describe("package sources", () => {
  it("import libsodium-wrappers-sumo only in sodium-test.ts", () => {
    // No Node types in this repo, so call Vite's glob through a narrow cast.
    const sources = (import.meta as unknown as { glob: GlobRaw }).glob(
      "./*.ts",
      { query: "?raw", import: "default", eager: true },
    );
    const importing = Object.entries(sources)
      .filter(([path]) => !path.endsWith(".test.ts"))
      .filter(([, source]) => source.includes("libsodium-wrappers-sumo"))
      .map(([path]) => path);
    expect(importing).toEqual(["./sodium-test.ts"]);
  });
});
