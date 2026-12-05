import { useEffect } from "react";
import { AppState } from "react-native";

import { usePlatform } from "../platform/context";
import { wireBackup } from "./wiring";

/**
 * No UI: runs the backup when it is due, when it is mounted, that is after
 * the unlock, and when the app comes back to the front. How often it really
 * runs is decided by the service. A failure is dropped: the backup in the
 * background must not break the app.
 */
export function BackupRunner() {
  const platform = usePlatform();
  useEffect(() => {
    const run = () => {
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
