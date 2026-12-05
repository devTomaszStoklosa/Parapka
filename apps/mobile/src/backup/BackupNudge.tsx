import { useEffect, useState } from "react";
import { View } from "react-native";

import { t } from "../i18n";
import { Button } from "../onboarding/controls";
import { usePlatform } from "../platform/context";
import { AppText } from "../ui/AppText";
import { spacing } from "../ui/theme";
import { BackupSetup } from "./BackupSetup";
import { createNudgeStore } from "./nudge-store";
import { wireBackup } from "./wiring";

/** One-time hint after pairing: offers the optional backup unless it is on or was dismissed. */
export function BackupNudge() {
  const platform = usePlatform();
  const [visible, setVisible] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);

  useEffect(() => {
    let current = true;
    Promise.all([
      wireBackup(platform).status(),
      createNudgeStore(platform.database).dismissed(),
    ])
      .then(([status, dismissed]) => {
        if (current) setVisible(!status.enabled && !dismissed);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [platform]);

  const dismiss = () => {
    setVisible(false);
    createNudgeStore(platform.database)
      .dismiss()
      .catch(() => undefined);
  };

  if (!visible) return null;
  if (setupOpen) return <BackupSetup onClose={dismiss} />;
  return (
    <View style={{ gap: spacing.md, marginTop: spacing.md }}>
      <AppText>{t("backup.nudge.text")}</AppText>
      <Button
        label={t("backup.nudge.enable")}
        onPress={() => {
          setSetupOpen(true);
        }}
      />
      <Button label={t("backup.nudge.later")} onPress={dismiss} />
    </View>
  );
}
