import { DETAIL_TOPICS } from "@parapka/content";
import type { ContentLibrary } from "@parapka/content";
import { View } from "react-native";

import { t } from "../i18n";
import { usePlatform } from "../platform/context";
import { AlertText } from "../ui/AlertText";
import { AppText } from "../ui/AppText";
import { LabelledSwitch } from "../ui/LabelledSwitch";
import { colors, spacing } from "../ui/theme";
import { loadContent } from "./content";
import { DetailTopicRow } from "./DetailTopicRow";
import { InformationalLabel } from "./InformationalLabel";
import {
  useDetailSettings,
  type DetailSettingsData,
} from "./use-detail-settings";

type Settings = ReturnType<typeof useDetailSettings>;

function Topics(props: {
  data: DetailSettingsData;
  setTopic: Settings["setTopic"];
}) {
  const { data } = props;
  return (
    <>
      {data.paused ? (
        <AppText style={{ color: colors.textMuted }}>
          {t("cycleDetail.paused")}
        </AppText>
      ) : null}
      {DETAIL_TOPICS.map((topic) => (
        <DetailTopicRow
          key={topic}
          topic={topic}
          examples={data.examples[topic]}
          value={data.topics.includes(topic)}
          paused={data.paused}
          onChange={(on) => {
            void props.setTopic(topic, on);
          }}
        />
      ))}
    </>
  );
}

function Ready(props: { data: DetailSettingsData; settings: Settings }) {
  const { data, settings } = props;
  return (
    <>
      <AppText>{t("cycleDetail.intro")}</AppText>
      <AppText>{t("cycleDetail.tier")}</AppText>
      <AppText>{t("cycleDetail.deletion")}</AppText>
      <InformationalLabel />
      <LabelledSwitch
        label={t("cycleDetail.consent")}
        value={data.consent}
        onChange={(on) => {
          void settings.setConsent(on);
        }}
      />
      {data.consent ? (
        <Topics data={data} setTopic={settings.setTopic} />
      ) : null}
      <LabelledSwitch
        label={t("cycleDetail.hormonal.label")}
        hint={t("cycleDetail.hormonal.hint")}
        value={data.hormonal}
        onChange={(on) => {
          void settings.setHormonal(on);
        }}
      />
      {data.error ? <AlertText>{data.error}</AlertText> : null}
    </>
  );
}

/** Settings section of the detailed hints: the consent, the topics with their texts, the hormonal flag. */
export function DetailHintsSettings({
  load = loadContent,
}: {
  load?: () => ContentLibrary | null;
}) {
  const settings = useDetailSettings(usePlatform(), load);
  const { state } = settings;
  if (state.status === "loading") return null;
  return (
    <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
      <AppText accessibilityRole="header" style={{ fontWeight: "bold" }}>
        {t("cycleDetail.title")}
      </AppText>
      {state.status === "explain-only" ? (
        <AppText>{t("cycleDetail.beforePairing")}</AppText>
      ) : null}
      {state.status === "unavailable" ? (
        <AlertText>{t("cycleDetail.unavailable")}</AlertText>
      ) : null}
      {state.status === "ready" ? (
        <Ready data={state} settings={settings} />
      ) : null}
    </View>
  );
}
