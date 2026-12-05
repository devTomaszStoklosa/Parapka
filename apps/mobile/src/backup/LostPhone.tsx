import { useState } from "react";
import { View } from "react-native";

import { t } from "../i18n";
import { Button } from "../onboarding/controls";
import { AppText } from "../ui/AppText";
import { spacing } from "../ui/theme";

/** "Utraciłem telefon": what to do after losing the phone (text only). */
export function LostPhone() {
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <Button
        label={t("backup.lost.action")}
        onPress={() => {
          setOpen(true);
        }}
      />
    );
  }
  return (
    <View style={{ gap: spacing.sm }}>
      <AppText style={{ fontWeight: "bold" }}>{t("backup.lost.title")}</AppText>
      <AppText>{t("backup.lost.withKey")}</AppText>
      <AppText>{t("backup.lost.noKey")}</AppText>
      <AppText>{t("backup.lost.partner")}</AppText>
      <Button
        label={t("backup.lost.close")}
        onPress={() => {
          setOpen(false);
        }}
      />
    </View>
  );
}
