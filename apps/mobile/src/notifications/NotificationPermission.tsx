import { useState, useEffect } from "react";
import { AppState, View } from "react-native";

import { t } from "../i18n";
import { Button } from "../onboarding/controls";
import type { Notifier, NotifierPermission } from "../platform/notifier";
import { AppText } from "../ui/AppText";
import { spacing } from "../ui/theme";

const TEXTS = {
  granted: "notifications.settings.permission.granted",
  denied: "notifications.settings.permission.denied",
  unsupported: "notifications.settings.permission.unsupported",
} as const;

function usePermission(notifier?: Notifier) {
  const [permission, setPermission] = useState<NotifierPermission>(
    notifier?.permission() ?? "unsupported",
  );
  useEffect(() => {
    const refresh = notifier?.refreshPermission;
    if (!refresh) return;
    const update = () => {
      void refresh()
        .then(setPermission)
        .catch(() => undefined);
    };
    update();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") update();
    });
    return () => {
      sub.remove();
    };
  }, [notifier]);
  return [permission, setPermission] as const;
}

/** Without a notifier the app shows only an in-app banner. */
export function NotificationPermission({ notifier }: { notifier?: Notifier }) {
  const [permission, setPermission] = usePermission(notifier);
  return (
    <View style={{ gap: spacing.sm }}>
      <AppText style={{ fontWeight: "bold" }}>
        {t("notifications.settings.permission.title")}
      </AppText>
      {permission === "default" && notifier ? (
        <Button
          primary
          label={t("notifications.settings.permission.enable")}
          onPress={() => {
            // Called straight from the press: the browser wants a user gesture.
            notifier
              .requestPermission()
              .then(setPermission)
              .catch(() => {
                setPermission(notifier.permission());
              });
          }}
        />
      ) : permission === "default" ? null : (
        <AppText>{t(TEXTS[permission])}</AppText>
      )}
      <AppText>{t("notifications.settings.permission.openTabOnly")}</AppText>
    </View>
  );
}
