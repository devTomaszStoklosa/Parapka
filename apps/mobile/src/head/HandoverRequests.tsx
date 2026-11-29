import { View } from "react-native";

import { t } from "../i18n";
import { Button } from "../onboarding/controls";
import { AppText } from "../ui/AppText";
import { Card } from "../ui/Card";
import { colors, radii, spacing } from "../ui/theme";
import type { HandoverView } from "./handover-service";
import type { HeadActions } from "./use-head-actions";

/** "I take it" and "Not this time" for one request. */
function RequestButtons(props: {
  request: HandoverView;
  actions: HeadActions;
}) {
  const { request, actions } = props;
  const { requestId, item } = request;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
      <Button
        label={t("head.actions.takeOver")}
        accessibilityLabel={t("head.handover.acceptLabel", {
          title: item.title,
        })}
        onPress={() => {
          actions.onAccept(requestId);
        }}
      />
      <Button
        label={t("head.handover.decline")}
        accessibilityLabel={t("head.handover.declineLabel", {
          title: item.title,
        })}
        onPress={() => {
          actions.onDecline(requestId);
        }}
      />
    </View>
  );
}

function RequestCard(props: {
  request: HandoverView;
  name: string;
  actions: HeadActions;
}) {
  const { request, name, actions } = props;
  const { item } = request;
  return (
    <View style={{ marginTop: spacing.sm }}>
      <Card>
        <AppText style={{ fontWeight: "bold" }}>{item.title}</AppText>
        <View
          style={{
            alignSelf: "flex-start",
            maxWidth: "100%",
            marginVertical: spacing.sm,
            paddingVertical: spacing.xs,
            paddingHorizontal: spacing.sm,
            borderRadius: radii.pill,
            backgroundColor: colors.personBTint,
          }}
        >
          <AppText style={{ fontSize: 13, color: colors.text }}>
            {t("head.handover.asks", { name })}
          </AppText>
        </View>
        <RequestButtons request={request} actions={actions} />
      </Card>
    </View>
  );
}

/** The requests of the partner to me, each to accept or to decline. */
export function HandoverRequests(props: {
  requests: readonly HandoverView[];
  partnerName: string | null;
  actions: HeadActions;
}) {
  const { requests, partnerName, actions } = props;
  if (requests.length === 0) return null;
  const name = partnerName ?? t("head.carriers.partner");
  return (
    <View style={{ marginTop: spacing.md }}>
      <AppText variant="title" accessibilityRole="header">
        {t("head.handover.title")}
      </AppText>
      {requests.map((request) => (
        <RequestCard
          key={request.requestId}
          request={request}
          name={name}
          actions={actions}
        />
      ))}
    </View>
  );
}
