import type { LocalDatabase } from "../data/local-database";
import type { DeviceCredentials, RelayClient } from "../net/relay-client";
import { RelayError } from "../net/relay-error";
import type { KeyStore } from "../platform/key-store";
import {
  OLD_SIGNING_KEY,
  PENDING_REVOCATION,
  RECOVERY_COLLECTION,
} from "./restore";

export interface RevocationDeps {
  readonly database: LocalDatabase;
  readonly keyStore: KeyStore;
  readonly client: (
    credentials: DeviceCredentials,
  ) => Pick<RelayClient, "deleteDevice">;
}

type Outcome = "none" | "done" | "offline" | "failed";

/** The relay no longer knows the old device: there is nothing left to delete. */
function isGone(error: unknown): boolean {
  return (
    error instanceof RelayError &&
    (error.kind === "notFound" || error.kind === "unauthorized")
  );
}

/**
 * Revokes the old phone after a restore (FR-REC-07): signs with its key from
 * the backup and deletes that device on the relay. Nothing is removed on a
 * network or server error, so the next run tries again.
 */
export function createRevocation(deps: RevocationDeps) {
  const { database, keyStore } = deps;
  let running: Promise<Outcome> | null = null;

  const record = () => database.get(RECOVERY_COLLECTION, PENDING_REVOCATION);
  const cleanUp = async () => {
    await keyStore.delete(OLD_SIGNING_KEY);
    await database.delete(RECOVERY_COLLECTION, PENDING_REVOCATION);
  };

  async function attempt(): Promise<Outcome> {
    const pending = await record();
    if (pending === null) return "none";
    const signingPrivateKey = await keyStore.get(OLD_SIGNING_KEY);
    if (signingPrivateKey === null) {
      await cleanUp();
      return "none";
    }
    const { oldDeviceId } = pending as { oldDeviceId: string };
    try {
      await deps
        .client({ deviceId: oldDeviceId, signingPrivateKey })
        .deleteDevice();
    } catch (error) {
      if (!isGone(error)) {
        return error instanceof RelayError && error.kind === "network"
          ? "offline"
          : "failed";
      }
    }
    await cleanUp();
    return "done";
  }

  return {
    /** True while the old device waits for the revocation. */
    async pending(): Promise<boolean> {
      return (await record()) !== null;
    },
    /** Parallel calls share one request. */
    run(): Promise<Outcome> {
      running ??= attempt().finally(() => {
        running = null;
      });
      return running;
    },
  };
}
