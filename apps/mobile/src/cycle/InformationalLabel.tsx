import { t } from "../i18n";
import { AppText } from "../ui/AppText";
import { colors } from "../ui/theme";

/** The label under detailed hints and expectations (FR-CYC-22): always visible. */
export function InformationalLabel() {
  return (
    <AppText style={{ color: colors.textMuted }}>
      {t("cycleDetail.informational")}
    </AppText>
  );
}
