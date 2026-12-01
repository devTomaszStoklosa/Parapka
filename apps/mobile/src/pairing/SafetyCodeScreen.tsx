import { useState } from "react";
import { View } from "react-native";

import { t } from "../i18n";
import { Button } from "../onboarding/controls";
import { AppText } from "../ui/AppText";
import { colors, radii, spacing } from "../ui/theme";
import type { Inviter } from "./inviter";

/** The code in two tiles of three digits; readers get one name for all of it. */
function CodeTiles({ code }: { code: string }) {
  return (
    <View style={{ marginVertical: spacing.md }}>
      <AppText
        accessibilityLabel={code.split("").join(" ")}
        style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}
      >
        {code}
      </AppText>
      <View
        aria-hidden
        importantForAccessibility="no-hide-descendants"
        style={{
          flexDirection: "row",
          justifyContent: "center",
          gap: spacing.sm,
        }}
      >
        {[code.slice(0, 3), code.slice(3)].map((group, index) => (
          <View
            key={index}
            style={{
              padding: spacing.md,
              borderRadius: radii.field,
              borderWidth: 1,
              borderColor: colors.borderSubtle,
              backgroundColor: colors.surface,
            }}
          >
            <AppText variant="title" style={{ letterSpacing: 4 }}>
              {group}
            </AppText>
          </View>
        ))}
      </View>
    </View>
  );
}

/** The six digits both phones show; the person compares them with the partner. */
export function SafetyCodeScreen({
  code,
  inviter,
  onConfirmed,
  onRejected,
}: {
  code: string;
  inviter: Pick<Inviter, "confirm" | "reject">;
  onConfirmed: () => void;
  onRejected: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const run = (action: () => Promise<void>, done: () => void) => () => {
    setFailed(false);
    action().then(done, () => {
      setFailed(true);
    });
  };
  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="title">{t("pairing.safety.title")}</AppText>
      <AppText>{t("pairing.safety.instruction")}</AppText>
      <CodeTiles code={code} />
      <Button
        primary
        label={t("pairing.safety.same")}
        onPress={run(() => inviter.confirm(), onConfirmed)}
      />
      <Button
        primary
        label={t("pairing.safety.different")}
        onPress={run(() => inviter.reject(), onRejected)}
      />
      {failed && (
        <AppText accessibilityRole="alert">{t("pairing.unavailable")}</AppText>
      )}
    </View>
  );
}
