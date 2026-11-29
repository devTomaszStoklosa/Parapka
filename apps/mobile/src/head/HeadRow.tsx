import { View } from "react-native";

import { personColors } from "../checkin/person-colors";
import { formatDate } from "../chores/planner-model";
import { t } from "../i18n";
import { Button } from "../onboarding/controls";
import type { PersonTones } from "../pairing/person-tone";
import { AppText } from "../ui/AppText";
import { Card } from "../ui/Card";
import { Chip, type ChipTone } from "../ui/Chip";
import { colors, radii, spacing } from "../ui/theme";
import {
  canConvert,
  canRequestHandover,
  canTakeOver,
  carrierText,
  detailLines,
} from "./head-model";
import type { HeadItem } from "./head-service";
import type { HeadActions } from "./use-head-actions";

/** The wait for the answer to a handover request, above the buttons. */
function WaitingNote({ request }: { request: "incoming" | "outgoing" | null }) {
  if (request !== "outgoing") return null;
  return (
    <AppText style={{ color: colors.textMuted }}>
      {t("head.handover.waiting")}
    </AppText>
  );
}

/** The "please take it over" button; the wait is shown above the buttons. */
function AskForHandover(props: {
  item: HeadItem;
  paired: boolean;
  request: "incoming" | "outgoing" | null;
  actions: HeadActions;
}) {
  const { item, paired, request, actions } = props;
  if (request !== null || !canRequestHandover(item, paired)) return null;
  return (
    <Button
      label={t("head.handover.request")}
      accessibilityLabel={t("head.actions.label", {
        action: t("head.handover.request"),
        title: item.title,
      })}
      onPress={() => {
        actions.onRequest(item.id);
      }}
    />
  );
}

/** The "I take it" button, with the swap icon. */
function TakeOverButton(props: { item: HeadItem; actions: HeadActions }) {
  const { item, actions } = props;
  return (
    <Button
      icon="swap"
      label={t("head.actions.takeOver")}
      accessibilityLabel={t("head.actions.label", {
        action: t("head.actions.takeOver"),
        title: item.title,
      })}
      onPress={() => {
        actions.onTakeOver(item.id);
      }}
    />
  );
}

/** The "turn into a chore" button, until the thing has a chore. */
function ConvertButton(props: { item: HeadItem; actions: HeadActions }) {
  const { item, actions } = props;
  if (!canConvert(item)) return null;
  return (
    <Button
      label={t("head.actions.convert")}
      accessibilityLabel={t("head.actions.label", {
        action: t("head.actions.convert"),
        title: item.title,
      })}
      onPress={() => {
        actions.onConvert(item.id);
      }}
    />
  );
}

/** The chip of the carrier: in the color of that person, neutral for the rest. */
function carrierTone(item: HeadItem, tones: PersonTones): ChipTone {
  if (item.carrier === "me") return personColors(tones.own).chip;
  if (item.carrier === "partner") return personColors(tones.partner).chip;
  return "neutral";
}

/** Three bars, as many filled as the weight; decoration, the weight is in the label. */
function WeightBars({ weight }: { weight: number }) {
  return (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={{ flexDirection: "row", alignItems: "flex-end", gap: 2 }}
    >
      {[1, 2, 3].map((bar) => (
        <View
          key={bar}
          style={{
            width: 4,
            height: 6 + bar * 4,
            borderRadius: radii.pill,
            backgroundColor: bar <= weight ? colors.text : colors.track,
          }}
        />
      ))}
    </View>
  );
}

/** The title, the chips, the weight bars, the due date and the wait. */
function RowSummary(props: {
  item: HeadItem;
  partnerName: string | null;
  tones: PersonTones;
  request: "incoming" | "outgoing" | null;
}) {
  const { item, partnerName, tones, request } = props;
  const notes = [
    ...(item.dueDate === null
      ? []
      : [t("head.due", { date: formatDate(item.dueDate) })]),
    ...(item.linkedChoreId === null ? [] : [t("head.inPlanner")]),
  ];
  return (
    <>
      <AppText style={{ fontWeight: "bold" }}>{item.title}</AppText>
      <View
        aria-hidden
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          gap: spacing.sm,
        }}
      >
        <Chip label={t(`head.categories.${item.category}`)} />
        <Chip
          label={carrierText(item.carrier, partnerName)}
          tone={carrierTone(item, tones)}
        />
        <WeightBars weight={item.weight} />
      </View>
      {notes.length === 0 ? null : (
        <AppText style={{ fontSize: 13, color: colors.textMuted }}>
          {notes.join(" · ")}
        </AppText>
      )}
      <WaitingNote request={request} />
    </>
  );
}

/** One open thing: the title, then category, carrier, due date and weight. */
export function HeadRow(props: {
  item: HeadItem;
  partnerName: string | null;
  paired: boolean;
  tones: PersonTones;
  /** Which pending request the item has, if any. */
  request: "incoming" | "outgoing" | null;
  actions: HeadActions;
}) {
  const { item, partnerName, paired, request, actions } = props;
  const details = detailLines(item, partnerName);
  return (
    <View style={{ marginTop: spacing.sm }}>
      <Card>
        <View
          accessible
          accessibilityLabel={[item.title, ...details].join(", ")}
          style={{ gap: spacing.sm }}
        >
          <RowSummary {...props} />
        </View>
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: spacing.sm,
            marginTop: spacing.sm,
          }}
        >
          {request !== "incoming" && canTakeOver(item, paired) ? (
            <TakeOverButton item={item} actions={actions} />
          ) : null}
          <AskForHandover {...props} />
          <ConvertButton item={item} actions={actions} />
          <Button
            label={t("head.actions.done")}
            accessibilityLabel={t("head.actions.label", {
              action: t("head.actions.done"),
              title: item.title,
            })}
            onPress={() => {
              actions.onDone(item.id);
            }}
          />
        </View>
      </Card>
    </View>
  );
}
