import { ScrollView } from "react-native";

import { BackupSettings } from "../backup/BackupSettings";
import { CheckinScheduleEntry } from "../checkin/CheckinScheduleSettings";
import { DeleteAllData } from "../data-control/DeleteAllData";
import { ExportData } from "../data-control/ExportData";
import { CyclePanelSettings } from "../cycle/CyclePanelSettings";
import { t } from "../i18n";
import { LockSettings } from "../lock/LockSettings";
import { PrivacySettings } from "../consent/PrivacySettings";
import { useConsentWiring } from "../consent/wiring";
import { NotificationSettings } from "../notifications/NotificationSettings";
import { ResearchReport } from "../research/ResearchReport";
import { PairingEntry } from "../pairing/PairingEntry";
import { usePlatform } from "../platform/context";
import { AppText } from "../ui/AppText";
import { spacing } from "../ui/theme";

export function SettingsScreen() {
  const { consent, profiles } = useConsentWiring(usePlatform());
  return (
    <ScrollView
      testID="settings-scroll"
      contentContainerStyle={{ padding: spacing.md }}
    >
      <AppText variant="title" accessibilityRole="header">
        {t("screens.settings.title")}
      </AppText>
      <AppText style={{ fontWeight: "bold", marginTop: spacing.md }}>
        {t("pairing.title")}
      </AppText>
      <PairingEntry />
      <CheckinScheduleEntry />
      <LockSettings />
      <PrivacySettings consent={consent} profiles={profiles} />
      <CyclePanelSettings />
      <NotificationSettings />
      <BackupSettings />
      <ExportData />
      <ResearchReport />
      <DeleteAllData />
    </ScrollView>
  );
}
