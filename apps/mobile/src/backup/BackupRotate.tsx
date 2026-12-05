import { useState } from "react";

import { t } from "../i18n";
import { Button } from "../onboarding/controls";
import { AppText } from "../ui/AppText";
import { BackupSetup } from "./BackupSetup";

type Phase = "idle" | "lead" | "setup";

/** The "change the recovery key" action: a short explanation, then the setup in rotate mode. */
export function BackupRotate(props: { onChanged: () => void }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const to = (next: Phase) => () => {
    setPhase(next);
  };

  if (phase === "setup") {
    return (
      <BackupSetup
        rotate
        onClose={() => {
          setPhase("idle");
          props.onChanged();
        }}
      />
    );
  }
  if (phase === "lead") {
    return (
      <>
        <AppText>{t("backup.rotate.lead")}</AppText>
        <Button
          primary
          label={t("backup.rotate.start")}
          onPress={to("setup")}
        />
        <Button label={t("backup.cancel")} onPress={to("idle")} />
      </>
    );
  }
  return <Button label={t("backup.rotate.action")} onPress={to("lead")} />;
}
