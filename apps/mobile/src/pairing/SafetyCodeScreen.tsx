import { useState } from "react";
import { View } from "react-native";

import { t } from "../i18n";
import { Button } from "../onboarding/controls";
import { AppText } from "../ui/AppText";
import { colors, spacing } from "../ui/theme";
import type { Inviter } from "./inviter";

function Tile({ digit }: { digit: string }) {
  return (
    <View
      style={{
        width: 44,
        flexShrink: 1,
        height: 56,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 14,
        backgroundColor: colors.surface,
      }}
    >
      <AppText variant="title" style={{ fontSize: 28 }}>
        {digit}
      </AppText>
    </View>
  );
}

/** One tile per digit in two groups of three; readers get one name for all of it. */
function CodeTiles({ code }: { code: string }) {
  const digits = code.split("");
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={digits.join(" ")}
      style={{
        marginVertical: spacing.md,
        flexDirection: "row",
        justifyContent: "center",
        alignItems: "center",
        gap: spacing.xs,
      }}
    >
      {[digits.slice(0, 3), digits.slice(3)].map((group, index) => (
        <View
          key={index}
          testID={`safety-code-group-${String(index + 1)}`}
          aria-hidden
          importantForAccessibility="no-hide-descendants"
          style={{
            flexDirection: "row",
            alignItems: "center",
            flexShrink: 1,
            gap: spacing.xs,
          }}
        >
          {index === 1 && (
            <View
              testID="safety-code-separator"
              style={{
                width: 10,
                height: 3,
                borderRadius: 2,
                marginRight: spacing.xs,
                backgroundColor: colors.border,
              }}
            />
          )}
          {group.map((digit, position) => (
            <Tile key={position} digit={digit} />
          ))}
        </View>
      ))}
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
        label={t("pairing.safety.different")}
        onPress={run(() => inviter.reject(), onRejected)}
      />
      {failed && (
        <AppText accessibilityRole="alert">{t("pairing.unavailable")}</AppText>
      )}
    </View>
  );
}
