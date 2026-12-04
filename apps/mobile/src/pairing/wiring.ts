import { decodeDevicePublicKeys } from "@parapka/crypto";
import { useCallback, useEffect, useState } from "react";

import type { ProfileRepository } from "../data/profile-repository";
import { wireConsent } from "../consent/wiring";
import type { ConsentRepository } from "../consent/consent-repository";
import { createIdentity, type Identity } from "../identity/identity";
import {
  createRelayClient,
  type RelayClient,
  type DeviceCredentials,
  type RelayFetch,
} from "../net/relay-client";
import type { Platform } from "../platform/context";
import {
  createPartnerProfileRepository,
  type PartnerProfileRepository,
} from "../sync/partner-profile-repository";
import {
  createPauseRepository,
  type PauseRepository,
} from "../sync/pause-repository";
import { wireSync } from "../sync/wiring";
import { createAcceptor, type Acceptor } from "./acceptor";
import { advanceHandshake, type HandshakeDeps } from "./handshake";
import { createInviter, type Inviter } from "./inviter";
import {
  createDisconnectRepository,
  type DisconnectRepository,
} from "./disconnect-repository";
import { createPairRepository, type PairRepository } from "./pair-repository";
import { SafetyCodeEnded, SafetyCodePending } from "./safety-code";

export interface Wiring {
  inviter: Inviter;
  acceptor: Acceptor;
  pairs: PairRepository;
  consent: ConsentRepository;
  profiles: ProfileRepository;
  partner: PartnerProfileRepository;
  loadSafetyCode: () => Promise<string>;
  disconnect: DisconnectRepository;
  onDisconnect: () => Promise<void>;
  pause: PauseRepository;
}

/** The saved safety code, or one step of the exchange when it is not saved yet. */
export function safetyCodeLoader(
  deps: HandshakeDeps & { pairs: PairRepository },
) {
  const { pairs } = deps;
  return async () => {
    const pair = await pairs.current();
    if (!pair) throw new Error("There is no pair to compare");
    if (pair.safetyCode !== undefined) return pair.safetyCode;
    if (!pair.handshake) {
      await pairs.remove();
      throw new SafetyCodeEnded("invalid");
    }
    const peer = decodeDevicePublicKeys({
      signing: pair.signingPublicKey,
      agreement: pair.agreementPublicKey,
    });
    const step = await advanceHandshake(deps, pair.handshake, peer);
    if (step.status === "invalid" || step.status === "expired") {
      await pairs.remove();
      throw new SafetyCodeEnded(step.status);
    }
    if (step.status !== "ready") throw new SafetyCodePending();
    await pairs.completeHandshake(step.safetyCode);
    return step.safetyCode;
  };
}

function wireRoles(
  platform: Platform,
  relay: RelayClient,
  identity: Identity,
  pairs: PairRepository,
) {
  const { sodium, clock } = platform;
  const inviter = createInviter({
    sodium,
    relay,
    identity,
    pairs,
    clock,
    appUrl: platform.appUrl,
  });
  const acceptor = createAcceptor({ sodium, relay, identity, pairs, clock });
  const loadSafetyCode = safetyCodeLoader({ sodium, relay, identity, pairs });
  return { inviter, acceptor, loadSafetyCode };
}

/** Builds the real dependencies; null when the device is not registered with the relay. */
export async function wire(platform: Platform): Promise<Wiring | null> {
  const { sodium, keyStore, database, sha256, clock } = platform;
  const fetch: RelayFetch = (url, init) => globalThis.fetch(url, init);
  const client = (credentials?: DeviceCredentials) =>
    createRelayClient({
      baseUrl: platform.relayUrl,
      fetch,
      sodium,
      sha256,
      ...(credentials ? { credentials } : {}),
    });
  const identity = createIdentity({
    sodium,
    keyStore,
    database,
    relay: () => client(),
  });
  if ((await identity.ensureRegistered()) !== "registered") return null;
  const credentials = await identity.credentials();
  if (!credentials) return null;
  const pairs = createPairRepository(database, keyStore, clock);
  const { inviter, acceptor, loadSafetyCode } = wireRoles(
    platform,
    client(credentials),
    identity,
    pairs,
  );
  const partner = createPartnerProfileRepository(database);
  return {
    inviter,
    acceptor,
    pairs,
    loadSafetyCode,
    partner,
    disconnect: createDisconnectRepository(database),
    onDisconnect: wireSync(platform).disconnect.bind(wireSync(platform)),
    pause: createPauseRepository(database),
    ...wireConsent(platform),
  };
}

/**
 * The real dependencies of the platform: "loading" while they are built, null
 * when the relay cannot be reached. `retry` builds them again.
 */
export function usePairingWiring(platform: Platform) {
  const [wiring, setWiring] = useState<Wiring | null | "loading">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setWiring("loading");
    void wire(platform)
      .catch(() => null)
      .then((result) => {
        if (active) setWiring(result);
      });
    return () => {
      active = false;
    };
  }, [platform, attempt]);

  const retry = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);
  return { wiring, retry };
}
