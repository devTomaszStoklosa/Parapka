import type { Sodium } from "@parapka/crypto";
import { requireNativeModule } from "expo";

type Bytes = Uint8Array;
interface Bridge {
  randomBytes(n: number): Bytes;
  signKeys(seed: Bytes | null): Bytes;
  sign: Sodium["sign"];
  verify: Sodium["verify"];
  kxKeys(): Bytes;
  session(client: boolean, pk: Bytes, sk: Bytes, peer: Bytes): Bytes;
  encrypt: Sodium["aeadEncrypt"];
  decrypt: Sodium["aeadDecrypt"];
  hash: Sodium["hash"];
  derive: Sodium["kdfDeriveFromKey"];
  pwhash: Sodium["pwhash"];
}

function pair(bytes: Bytes) {
  return { publicKey: bytes.slice(0, 32), privateKey: bytes.slice(32) };
}

function session(bytes: Bytes) {
  return { sharedRx: bytes.slice(0, 32), sharedTx: bytes.slice(32) };
}

export function createAndroidSodium(): Sodium {
  const api = requireNativeModule<Bridge>("ParapkaSodium");
  return {
    randomBytes: (n) => api.randomBytes(n),
    signKeyPair: () => pair(api.signKeys(null)),
    signKeyPairFromSeed: (seed) => pair(api.signKeys(seed)),
    sign: (msg, key) => api.sign(msg, key),
    verify: (sig, msg, key) => api.verify(sig, msg, key),
    kxKeyPair: () => pair(api.kxKeys()),
    kxClientSessionKeys: (pk, sk, peer) =>
      session(api.session(true, pk, sk, peer)),
    kxServerSessionKeys: (pk, sk, peer) =>
      session(api.session(false, pk, sk, peer)),
    aeadEncrypt: (msg, ad, nonce, key) =>
      api.encrypt(msg, ad ?? new Uint8Array(0), nonce, key),
    aeadDecrypt: (msg, ad, nonce, key) =>
      api.decrypt(msg, ad ?? new Uint8Array(0), nonce, key),
    hash: (n, data, key) => api.hash(n, data, key ?? null),
    kdfDeriveFromKey: (n, id, ctx, key) => api.derive(n, id, ctx, key),
    pwhash: (n, password, salt) => api.pwhash(n, password, salt),
  };
}
