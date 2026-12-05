import { t } from "../i18n";
import { AppText } from "../ui/AppText";
import { Button } from "./controls";

/** The way from the first onboarding step to restoring a backup. */
export function RestoreEntry(props: { onPress: () => void }) {
  return (
    <>
      <AppText>{t("backup.restore.entryHint")}</AppText>
      <Button label={t("backup.restore.entry")} onPress={props.onPress} />
    </>
  );
}
