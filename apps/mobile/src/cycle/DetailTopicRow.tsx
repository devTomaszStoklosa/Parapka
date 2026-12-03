import type { DetailTopic } from "@parapka/content";
import { View } from "react-native";

import { t, type TranslationKey } from "../i18n";
import { AppText } from "../ui/AppText";
import { LabelledSwitch } from "../ui/LabelledSwitch";
import { colors, spacing } from "../ui/theme";

/** The topic ids use underscores, the text keys hyphens. */
function labelKey(topic: DetailTopic) {
  return `cycleDetail.topics.${topic.replace(/_/g, "-")}` as TranslationKey;
}

/** One topic:the two texts the partner would see, then the switch. */
export function DetailTopicRow(props: {
  topic: DetailTopic;
  examples: readonly string[];
  value: boolean;
  paused: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View style={{ gap: spacing.xs }}>
      <AppText style={{ color: colors.textMuted }}>
        {t("cycleDetail.examples")}
      </AppText>
      {props.examples.map((text) => (
        <AppText key={text}>{text}</AppText>
      ))}
      <View
        aria-disabled={props.paused}
        pointerEvents={props.paused ? "none" : "auto"}
        style={{ opacity: props.paused ? 0.5 : 1 }}
      >
        <LabelledSwitch
          label={t(labelKey(props.topic))}
          hint={
            props.topic === "intimacy"
              ? t("cycleDetail.intimacyNote")
              : undefined
          }
          value={props.value}
          onChange={props.onChange}
        />
      </View>
    </View>
  );
}
