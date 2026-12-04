import { View } from "react-native";

import { t, type TranslationKey } from "../i18n";
import { Button } from "../onboarding/controls";
import { AppText } from "../ui/AppText";
import type { Acceptor } from "./acceptor";
import { PasteInvitation } from "./PasteInvitation";

type IdleTarget =
  { kind: "invite" } | { kind: "waiting" } | { kind: "safety"; code: string };

/** The start of the Pair section: invite, paste a link, or read what ended. */
export function IdleView({
  rejected,
  notice,
  acceptor,
  go,
}: {
  rejected: boolean;
  notice?: TranslationKey | undefined;
  acceptor: Pick<Acceptor, "accept">;
  go: (next: IdleTarget) => () => void;
}) {
  return (
    <View>
      {rejected && (
        <AppText accessibilityRole="alert">{t("pairing.rejected")}</AppText>
      )}
      {notice && <AppText accessibilityRole="alert">{t(notice)}</AppText>}
      <Button
        primary
        label={t("pairing.invite")}
        onPress={go({ kind: "invite" })}
      />
      <PasteInvitation
        acceptor={acceptor}
        onAccepted={(code) => {
          go({ kind: "safety", code })();
        }}
        onWaiting={go({ kind: "waiting" })}
      />
    </View>
  );
}
