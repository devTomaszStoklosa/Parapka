/** The exchange of the safety code is still going on. */
export class SafetyCodePending extends Error {}

/** The exchange failed and the pair was removed. */
export class SafetyCodeEnded extends Error {
  constructor(readonly reason: "invalid" | "expired") {
    super("The exchange ended");
  }
}
