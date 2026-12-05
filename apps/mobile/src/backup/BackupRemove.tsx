import { useState } from "react";
import { View } from "react-native";

import { t } from "../i18n";
import { Button } from "../onboarding/controls";
import { usePlatform } from "../platform/context";
import { AlertText } from "../ui/AlertText";
import { AppText } from "../ui/AppText";
import { spacing } from "../ui/theme";
import { wireBackup } from "./wiring";

/** State of the removal: the running flag and the error text of the last attempt. */
function useRemove(onChanged: () => void) {
  const platform = usePlatform();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = () => {
    setWorking(true);
    setError(null);
    void wireBackup(platform)
      .disable()
      .then(
        (result) => (result === "done" ? null : t(`backup.remove.${result}`)),
        () => t("backup.remove.failed"),
      )
      .then((text) => {
        setError(text);
        setWorking(false);
        if (text === null) onChanged();
      });
  };
  return { working, error, run };
}

/** "Usuń kopię" with a confirmation; a failed attempt leaves it open for a retry. */
export function BackupRemove(props: { onChanged: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const { working, error, run } = useRemove(props.onChanged);

  if (!confirming) {
    return (
      <Button
        label={t("backup.remove.action")}
        onPress={() => {
          setConfirming(true);
        }}
      />
    );
  }
  return (
    <View style={{ gap: spacing.sm }}>
      <AppText>{t("backup.remove.confirm")}</AppText>
      {error === null ? null : <AlertText>{error}</AlertText>}
      <Button
        label={
          working
            ? t("backup.remove.working")
            : t("backup.remove.confirmAction")
        }
        disabled={working}
        onPress={run}
      />
      <Button
        label={t("backup.cancel")}
        disabled={working}
        onPress={() => {
          setConfirming(false);
        }}
      />
    </View>
  );
}
