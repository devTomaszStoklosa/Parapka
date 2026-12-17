import * as Notifications from "expo-notifications";
import type { Notifier, NotifierPermission } from "./notifier";

const channelId = "reminders";
function status({
  granted,
  canAskAgain,
}: Notifications.NotificationPermissionsStatus): NotifierPermission {
  if (granted) return "granted";
  return canAskAgain ? "default" : "denied";
}

export async function androidNotifier(): Promise<Notifier> {
  Notifications.setNotificationHandler({
    handleNotification: () =>
      Promise.resolve({
        shouldPlaySound: false,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
  });
  await Notifications.setNotificationChannelAsync(channelId, {
    name: "Przypomnienia",
    importance: Notifications.AndroidImportance.DEFAULT,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
  });
  let permission = status(await Notifications.getPermissionsAsync());
  return {
    permission: () => permission,
    async refreshPermission() {
      permission = status(await Notifications.getPermissionsAsync());
      return permission;
    },
    async requestPermission() {
      permission = status(await Notifications.requestPermissionsAsync());
      return permission;
    },
    async show({ title, body, tag }) {
      try {
        permission = status(await Notifications.getPermissionsAsync());
        if (permission !== "granted") return false;
        await Notifications.scheduleNotificationAsync({
          identifier: tag,
          content: { title, body },
          trigger: { channelId },
        });
        return true;
      } catch {
        return false;
      }
    },
  };
}
