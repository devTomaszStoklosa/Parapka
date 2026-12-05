import { wireChores } from "../chores/wiring";
import type { Platform } from "../platform/context";
import { createRevocation } from "./revocation";

function buildRevocation(platform: Platform) {
  return createRevocation({
    database: platform.database,
    keyStore: platform.keyStore,
    client: (credentials) => wireChores(platform).client(credentials),
  });
}

const wiredRevocations = new WeakMap<
  Platform,
  ReturnType<typeof buildRevocation>
>();

/** The revocation of the old phone on the platform: one per platform. */
export function wireRevocation(platform: Platform) {
  const revocation =
    wiredRevocations.get(platform) ?? buildRevocation(platform);
  wiredRevocations.set(platform, revocation);
  return revocation;
}
