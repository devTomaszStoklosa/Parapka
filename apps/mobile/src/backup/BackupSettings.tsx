import { useEffect, useState } from "react";
import { View } from "react-native";

import { t } from "../i18n";
import { Button } from "../onboarding/controls";
import { usePlatform } from "../platform/context";
import { AlertText } from "../ui/AlertText";
import { AppText } from "../ui/AppText";
import { spacing } from "../ui/theme";
import { BackupSetup } from "./BackupSetup";
import { BackupStatus } from "./BackupStatus";
import type { BackupStatusData } from "./BackupStatus";
import { wireBackup } from "./wiring";

/** Reads the backup status; `reload` reads it again. */
function useBackupData() {
  const platform = usePlatform();
  const [data, setData] = useState<BackupStatusData | null>(null);
  const [failed, setFailed] = useState(false);
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    let current = true;
    wireBackup(platform)
      .status()
      .then((status) => {
        if (!current) return;
        setData(status);
        setFailed(false);
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [platform, reloads]);

  const reload = () => {
    setReloads((n) => n + 1);
  };
  return { data, failed, reload };
}

/** Settings section "Kopia i odzyskiwanie": the state of the backup and its setup. */
export function BackupSettings() {
  const platform = usePlatform();
  const { data, failed, reload } = useBackupData();
  const [setupOpen, setSetupOpen] = useState(false);

  const closeSetup = () => {
    setSetupOpen(false);
    reload();
  };
  const enabled = data === null ? null : data.enabled;
  return (
    <View style={{ gap: spacing.md, marginTop: spacing.md }}>
      <AppText style={{ fontWeight: "bold" }}>{t("backup.title")}</AppText>
      {failed ? <AlertText>{t("backup.failed")}</AlertText> : null}
      {data !== null && data.enabled ? (
        <>
          <AppText>{t("backup.enabled")}</AppText>
          <BackupStatus
            status={data}
            nowMs={platform.clock.nowMs()}
            onChanged={reload}
          />
        </>
      ) : null}
      {enabled === false ? <AppText>{t("backup.intro")}</AppText> : null}
      {enabled === false && !setupOpen ? (
        <Button
          label={t("backup.enable")}
          onPress={() => {
            setSetupOpen(true);
          }}
        />
      ) : null}
      {enabled === false && setupOpen ? (
        <BackupSetup onClose={closeSetup} />
      ) : null}
    </View>
  );
}
