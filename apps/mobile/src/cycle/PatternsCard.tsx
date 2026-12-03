import type { CyclePattern } from "@parapka/domain";
import { View } from "react-native";

import { t } from "../i18n";
import { usePlatform } from "../platform/context";
import { AppText } from "../ui/AppText";
import { Card } from "../ui/Card";
import { colors, spacing } from "../ui/theme";
import { patternSentences } from "./pattern-text";
import { usePatterns } from "./use-patterns";

/** The card "Twoje wzorce" for patterns; nothing when there are none. */
export function PatternsView({
  patterns,
}: {
  patterns: readonly CyclePattern[];
}) {
  if (patterns.length === 0) return null;
  return (
    <Card>
      <View style={{ gap: spacing.md }}>
        <AppText variant="title" accessibilityRole="header">
          {t("patterns.title")}
        </AppText>
        {patternSentences(patterns).map((text) => (
          <AppText key={text}>{text}</AppText>
        ))}
        <AppText style={{ color: colors.textMuted }}>
          {t("patterns.note")}
        </AppText>
      </View>
    </Card>
  );
}

/** The card "Twoje wzorce" (FR-CYC-21): local only, no actions. */
export function PatternsCard() {
  return <PatternsView patterns={usePatterns(usePlatform())} />;
}
