import { View } from "react-native";

import { t } from "../i18n";
import { AppText } from "./AppText";
import { colors, spacing } from "./theme";

/** The permanent banner of the test version (NFR-PLAT-03); it cannot be closed. */
export function TestModeBanner() {
  return (
    <View
      accessibilityRole="alert"
      testID="test-mode-banner"
      style={{
        backgroundColor: colors.surface,
        paddingVertical: spacing.sm,
        paddingHorizontal: spacing.md,
      }}
    >
      <AppText>{t("app.testMode")}</AppText>
    </View>
  );
}
