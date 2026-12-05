import { useEffect, useState } from "react";
import { View } from "react-native";

import { t } from "../i18n";
import { Button } from "../onboarding/controls";
import { usePlatform } from "../platform/context";
import { AlertText } from "../ui/AlertText";
import { AppText } from "../ui/AppText";
import { spacing } from "../ui/theme";
import { BackupRemove } from "./BackupRemove";
import { BackupRotate } from "./BackupRotate";
import { BackupSetup } from "./BackupSetup";
import { BackupStatus } from "./BackupStatus";
import type { BackupStatusData } from "./BackupStatus";
import { LostPhone } from "./LostPhone";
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

/** Intro, the enable button and the setup of a backup that is off. */
function BackupDisabled(props: { onChanged: () => void }) {
  const [setupOpen, setSetupOpen] = useState(false);

  const closeSetup = () => {
    setSetupOpen(false);
    props.onChanged();
  };
  return (
    <>
      <AppText>{t("backup.intro")}</AppText>
      {setupOpen ? (
        <BackupSetup onClose={closeSetup} />
      ) : (
        <Button
          label={t("backup.enable")}
          onPress={() => {
            setSetupOpen(true);
          }}
        />
      )}
    </>
  );
}

/** Settings section "Kopia i odzyskiwanie": the state of the backup and its setup. */
export function BackupSettings() {
  const platform = usePlatform();
  const { data, failed, reload } = useBackupData();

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
          <BackupRotate onChanged={reload} />
          <BackupRemove onChanged={reload} />
        </>
      ) : null}
      {data !== null && !data.enabled ? (
        <BackupDisabled onChanged={reload} />
      ) : null}
      {data !== null && !failed ? <LostPhone /> : null}
    </View>
  );
}
