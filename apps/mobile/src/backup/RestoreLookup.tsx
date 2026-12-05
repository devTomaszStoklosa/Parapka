import { useState } from "react";
import { View } from "react-native";

import { t } from "../i18n";
import { Button, Field } from "../onboarding/controls";
import { usePlatform } from "../platform/context";
import { AlertText } from "../ui/AlertText";
import { AppText } from "../ui/AppText";
import { spacing } from "../ui/theme";
import type { FoundBackup, LookupError } from "./restore-source";
import { wireRestore } from "./restore-wiring";

function useLookup(onFound: (found: FoundBackup) => void) {
  const platform = usePlatform();
  const [text, setText] = useState("");
  const [error, setError] = useState<LookupError | null>(null);
  const [busy, setBusy] = useState(false);
  const search = () => {
    setError(null);
    setBusy(true);
    wireRestore(platform)
      .lookup(text)
      .then(
        (result) => {
          setBusy(false);
          if (result.ok) {
            setText("");
            onFound(result.backup);
          } else setError(result.error);
        },
        () => {
          setBusy(false);
          setError("failed");
        },
      );
  };
  return { text, setText, error, busy, search };
}

/** Typing the recovery key on a new phone and looking up its backup. */
export function RestoreLookup(props: {
  onFound: (found: FoundBackup) => void;
  onCancel: () => void;
}) {
  const { text, setText, error, busy, search } = useLookup(props.onFound);
  return (
    <View style={{ gap: spacing.md, marginTop: spacing.md }}>
      <AppText style={{ fontWeight: "bold" }} accessibilityRole="header">
        {t("backup.restore.title")}
      </AppText>
      <AppText>{t("backup.restore.lead")}</AppText>
      <Field
        label={t("backup.restore.keyLabel")}
        value={text}
        onChange={setText}
      />
      {error ? (
        <AlertText>{t(`backup.restore.errors.${error}`)}</AlertText>
      ) : null}
      <Button
        primary
        label={t(busy ? "backup.restore.searching" : "backup.restore.search")}
        disabled={text.trim() === "" || busy}
        onPress={search}
      />
      <Button label={t("backup.restore.back")} onPress={props.onCancel} />
    </View>
  );
}
