import type { ReactNode } from "react";
import { StatusBar } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { colors } from "./theme";

export function Frame({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        {children}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
