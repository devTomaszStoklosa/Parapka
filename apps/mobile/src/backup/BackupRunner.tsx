import { useEffect } from "react";
import { AppState } from "react-native";

import { usePlatform } from "../platform/context";
import { wireRevocation } from "./revocation-wiring";
import { wireBackup } from "./wiring";

/**
 * No UI: when it is mounted, that is after the unlock, and when the app comes
 * back to the front, it revokes the old phone after a restore (a pending
 * revocation is retried this way) and runs the backup when it is due. How
 * often the backup really runs is decided by the service. A failure of either
 * is dropped and never blocks the other: the work in the background must not
 * break the app.
 */
export function BackupRunner() {
  const platform = usePlatform();
  useEffect(() => {
    const run = () => {
      wireRevocation(platform)
        .run()
        .catch(() => undefined);
      wireBackup(platform)
        .runIfDue()
        .catch(() => undefined);
    };
    run();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") run();
    });
    return () => {
      subscription.remove();
    };
  }, [platform]);
  return null;
}
