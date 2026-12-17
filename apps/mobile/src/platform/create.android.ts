import * as Crypto from "expo-crypto";
import * as SQLite from "expo-sqlite";
import * as SecureStore from "expo-secure-store";
import { preventScreenCaptureAsync } from "expo-screen-capture";
import { Linking } from "react-native";
import { sqlCipherDatabase } from "../data/sqlcipher";
import { configuredRelayUrl } from "../net/relay-config";
import type { SocketLike } from "../net/relay-socket";
import type { Platform } from "./context";
import { systemClock } from "./clock";
import { secureKeys } from "./secure-keys";
import { createAndroidSodium } from "./sodium-bridge.android";
import { androidNotifier } from "./notifier-bridge.android";
import { androidShare } from "./share-bridge.android";
import { androidInvitation, APP_URL } from "./android-links";

const DATABASE = "parapka.db";
let consumed = false;
async function initialLink() {
  if (consumed) return null;
  const url = await Linking.getInitialURL();
  consumed = true;
  return androidInvitation(url ?? null);
}

export async function createPlatform(): Promise<Platform> {
  await preventScreenCaptureAsync();
  const sodium = createAndroidSodium();
  const keyStore = secureKeys({
    ...SecureStore,
    async deleteItemAsync(name) {
      await SecureStore.deleteItemAsync("parapka.biometry");
      await SecureStore.deleteItemAsync(name);
    },
  });
  const database = sqlCipherDatabase({
    keys: keyStore,
    sodium,
    open: () => SQLite.openDatabaseAsync(DATABASE, { useNewConnection: true }),
    remove: () => SQLite.deleteDatabaseAsync(DATABASE),
  });
  const invitation = await initialLink();
  return {
    sodium,
    keyStore,
    database,
    clock: systemClock,
    sha256: async (bytes) =>
      new Uint8Array(
        await Crypto.digest(
          Crypto.CryptoDigestAlgorithm.SHA256,
          new Uint8Array(bytes),
        ),
      ),
    appUrl: APP_URL,
    relayUrl: configuredRelayUrl(),
    createSocket: (url) => new WebSocket(url) as SocketLike,
    launchInvitation: () => invitation,
    subscribeInvitation(receive) {
      const subscription = Linking.addEventListener("url", ({ url }) => {
        const text = androidInvitation(url);
        if (text) receive(text);
      });
      return () => {
        subscription.remove();
      };
    },
    notifier: await androidNotifier().catch(() => undefined),
    fileShare: androidShare,
  };
}
