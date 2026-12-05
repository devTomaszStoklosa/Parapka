import { useEffect, useState } from "react";
import { View } from "react-native";

import { t } from "../i18n";
import { Button } from "../onboarding/controls";
import { usePlatform } from "../platform/context";
import { AlertText } from "../ui/AlertText";
import { AppText } from "../ui/AppText";
import { spacing } from "../ui/theme";
import { BackupSetup } from "./BackupSetup";
import { wireBackup } from "./wiring";

/** Settings section "Kopia i odzyskiwanie": the state of the backup and its setup. */
export function BackupSettings() {
  const platform = usePlatform();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    let current = true;
    wireBackup(platform)
      .status()
      .then((status) => {
        if (!current) return;
        setEnabled(status.enabled);
        setFailed(false);
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [platform, reloads]);

  const closeSetup = () => {
    setSetupOpen(false);
    setReloads((n) => n + 1);
  };
  return (
    <View style={{ gap: spacing.md, marginTop: spacing.md }}>
      <AppText style={{ fontWeight: "bold" }}>{t("backup.title")}</AppText>
      {failed ? <AlertText>{t("backup.failed")}</AlertText> : null}
      {enabled === true ? <AppText>{t("backup.enabled")}</AppText> : null}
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
