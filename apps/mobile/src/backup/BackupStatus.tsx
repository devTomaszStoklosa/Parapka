import { useState } from "react";
import { View } from "react-native";

import { t } from "../i18n";
import { Button } from "../onboarding/controls";
import { usePlatform } from "../platform/context";
import { AlertText } from "../ui/AlertText";
import { AppText } from "../ui/AppText";
import { spacing } from "../ui/theme";
import { STALE_AFTER_MS } from "./backup-service";
import type { BackupService } from "./backup-service";
import { wireBackup } from "./wiring";

export type BackupStatusData = Awaited<ReturnType<BackupService["status"]>>;

type Failure = NonNullable<BackupStatusData["lastFailure"]>;

const formatter = new Intl.DateTimeFormat("pl-PL", {
  dateStyle: "medium",
  timeStyle: "short",
});

function failureText(reason: Failure): string {
  return t(`backup.status.failure.${reason}`);
}

/** State of the "back up now" button: the running flag and the last outcome text. */
function useBackupNow(onChanged: () => void) {
  const platform = usePlatform();
  const [working, setWorking] = useState(false);
  const [outcome, setOutcome] = useState<string | null>(null);
  const run = () => {
    setWorking(true);
    setOutcome(null);
    void wireBackup(platform)
      .backupNow()
      .then(
        (result) =>
          result === "done" ? t("backup.status.nowDone") : failureText(result),
        () => t("backup.failed"),
      )
      .then((text) => {
        setOutcome(text);
        setWorking(false);
        onChanged();
      });
  };
  return { working, outcome, run };
}

/** Backup status in the settings: last copy date, warnings and "back up now". */
export function BackupStatus(props: {
  status: BackupStatusData;
  nowMs: number;
  onChanged: () => void;
}) {
  const { status, nowMs } = props;
  const { working, outcome, run } = useBackupNow(props.onChanged);
  const { lastSuccessAtMs, lastFailure } = status;
  const stale =
    lastSuccessAtMs !== null && nowMs - lastSuccessAtMs >= STALE_AFTER_MS;

  return (
    <View style={{ gap: spacing.sm }}>
      <AppText>
        {lastSuccessAtMs === null
          ? t("backup.status.never")
          : t("backup.status.last", {
              time: formatter.format(new Date(lastSuccessAtMs)),
            })}
      </AppText>
      {lastFailure !== null ? (
        <AlertText>{failureText(lastFailure)}</AlertText>
      ) : null}
      {stale ? <AlertText>{t("backup.status.stale")}</AlertText> : null}
      {status.pendingDeletion ? (
        <AppText>{t("backup.status.pendingDeletion")}</AppText>
      ) : null}
      <Button
        label={working ? t("backup.status.working") : t("backup.status.now")}
        disabled={working}
        onPress={run}
      />
      {outcome === null ? null : <AppText>{outcome}</AppText>}
    </View>
  );
}
