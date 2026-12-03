import { useState } from "react";
import { View } from "react-native";

import { t } from "../i18n";
import { Button } from "../onboarding/controls";
import { usePlatform } from "../platform/context";
import { AppText } from "../ui/AppText";
import { Card } from "../ui/Card";
import { Chip } from "../ui/Chip";
import { colors, spacing } from "../ui/theme";
import { InformationalLabel } from "./InformationalLabel";
import type { UpcomingDays, UpcomingGroup } from "./upcoming-days";
import { useUpcomingDays } from "./use-upcoming-days";

type ListModel = Extract<UpcomingDays, { status: "list" }>;

const DAY_KEYS = ["today", "tomorrow", "in2", "in3"] as const;

const dayName = (offset: number) =>
  t(`expectations.days.${DAY_KEYS[offset] ?? "in3"}`);

/** "Dziś i jutro", "Dziś – za 2 dni" or one day. */
function groupLabel({ first, last }: UpcomingGroup): string {
  if (first === last) return dayName(first);
  const to = dayName(last).toLowerCase();
  return t(last === first + 1 ? "expectations.pair" : "expectations.range", {
    from: dayName(first),
    to,
  });
}

function Group({ group }: { group: UpcomingGroup }) {
  return (
    <View style={{ gap: spacing.sm }}>
      <AppText>{groupLabel(group)}</AppText>
      <AppText style={{ color: colors.textMuted }}>
        {t("cycle.phaseEstimate", { name: t(`cycle.phases.${group.phase}`) })}
      </AppText>
      {group.may.length > 0 ? (
        <View style={{ gap: spacing.xs }}>
          <AppText accessibilityRole="header">{t("expectations.may")}</AppText>
          {group.may.map((entry) => (
            <View key={entry.id} style={{ gap: spacing.xs }}>
              <AppText>{entry.text}</AppText>
              {entry.frequency ? (
                <View style={{ flexDirection: "row" }}>
                  <Chip
                    label={t(`expectations.frequency.${entry.frequency}`)}
                  />
                </View>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
      {group.helps.length > 0 ? (
        <View style={{ gap: spacing.xs }}>
          <AppText accessibilityRole="header">
            {t("expectations.helps")}
          </AppText>
          {group.helps.map((entry) => (
            <AppText key={entry.id}>{entry.text}</AppText>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Doctor({ entries }: { entries: ListModel["doctor"] }) {
  const [open, setOpen] = useState(false);
  if (entries.length === 0) return null;
  return (
    <View style={{ gap: spacing.sm }}>
      <Button
        label={t("expectations.doctor")}
        expanded={open}
        onPress={() => {
          setOpen(!open);
        }}
      />
      {open
        ? entries.map((entry) => <AppText key={entry.id}>{entry.text}</AppText>)
        : null}
    </View>
  );
}

/** The card "Najbliższe dni" for a model; nothing for `hidden`. */
export function UpcomingDaysView({ model }: { model: UpcomingDays | null }) {
  if (model === null || model.status === "hidden") return null;
  return (
    <Card>
      <View style={{ gap: spacing.md }}>
        <AppText variant="title" accessibilityRole="header">
          {t("expectations.title")}
        </AppText>
        {model.status === "list" ? (
          <>
            {model.groups.map((group) => (
              <Group key={group.first} group={group} />
            ))}
            <Doctor entries={model.doctor} />
            <InformationalLabel />
          </>
        ) : (
          <AppText>
            {t(
              model.status === "hormonal"
                ? "expectations.hormonal"
                : "expectations.unreliable",
            )}
          </AppText>
        )}
      </View>
    </Card>
  );
}

/** The card "Najbliższe dni" (FR-CYC-20): local only, no actions. */
export function UpcomingDaysCard() {
  return <UpcomingDaysView model={useUpcomingDays(usePlatform())} />;
}
