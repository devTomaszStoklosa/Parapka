import type { Sodium } from "@parapka/crypto";
import type { Clock } from "@parapka/domain";
import type { LocalDatabase } from "../data/local-database";
import { createContext, useContext, type ReactNode } from "react";
import type { SocketLike } from "../net/relay-socket";
import type { FileShare } from "./file-share";
import type { KeyStore } from "./key-store";
import type { Notifier } from "./notifier";
import type { Sha256 } from "./sha256";

/** Platform dependencies that screens receive through context (spec 7.2). */
export interface Platform {
  sodium: Sodium;
  keyStore: KeyStore;
  clock: Clock;
  /** Encrypted local database, opened and migrated. */
  database: LocalDatabase;
  sha256: Sha256;
  /** Address of the relay, from the configuration. */
  relayUrl: string;
  /** Address the app is served from, the base of invitation links. */
  appUrl: string;
  /** Opens a WebSocket to the relay. */
  createSocket?: (url: string) => SocketLike;
  /** The invitation text the app was opened with (`/pair#<text>`), read once. */
  launchInvitation?: () => string | null;
  subscribeInvitation?: (receive: (text: string) => void) => () => void;
  /** Shows notifications outside the app; without it only the in-app banner is shown. */
  notifier?: Notifier;
  /** Saves or shares a file through the system; without it the export is hidden. */
  fileShare?: FileShare;
  /** Test version: shows a permanent banner, because the keys are not protected by hardware (NFR-PLAT-03). */
  testMode?: boolean;
}

const PlatformContext = createContext<Platform | null>(null);

export function PlatformProvider(props: {
  platform: Platform;
  children: ReactNode;
}) {
  return (
    <PlatformContext.Provider value={props.platform}>
      {props.children}
    </PlatformContext.Provider>
  );
}

export function usePlatform(): Platform {
  const platform = useContext(PlatformContext);
  if (!platform) {
    throw new Error("usePlatform must be used inside a PlatformProvider");
  }
  return platform;
}
