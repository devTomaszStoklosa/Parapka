import { useEffect } from "react";
import { BackHandler, Platform } from "react-native";

// A handler is registered only while the screen has an in-app destination.
export function useBack(enabled: boolean, goBack: () => void) {
  useEffect(() => {
    if (Platform.OS !== "android" || !enabled) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      goBack();
      return true;
    });
    return () => {
      sub.remove();
    };
  }, [enabled, goBack]);
}
