import { useEffect, useReducer } from "react";
import { View } from "react-native";

import { CycleScreen } from "../cycle/CycleScreen";
import { HeadScreen } from "../head/HeadScreen";
import { PlannerScreen } from "../chores/PlannerScreen";
import { SettingsScreen } from "../screens/SettingsScreen";
import { TodayScreen } from "../today/TodayScreen";
import { colors } from "../ui/theme";
import { useBack } from "./use-back";
import {
  initialNavState,
  navReducer,
  TAB_IDS,
  type TabId,
} from "./stack-state";
import { TAB_BAR_BOTTOM, TAB_BAR_HEIGHT, TabBar } from "./TabBar";

function useTabs(cycleEnabled: boolean) {
  const [state, dispatch] = useReducer(navReducer, initialNavState);
  const tabs = TAB_IDS.filter((tab) => cycleEnabled || tab !== "cycle");
  // The cycle tab may disappear while it is active.
  const active = tabs.includes(state.active) ? state.active : "today";

  const select = (tab: TabId) => {
    dispatch({ type: "select", tab });
  };
  useBack(active !== "today", () => {
    select("today");
  });

  // Keep the reducer in sync, so push and pop act on the visible tab.
  useEffect(() => {
    if (active !== state.active) {
      dispatch({ type: "select", tab: active });
    }
  }, [active, state.active]);

  return { tabs, active, select };
}

export function TabNavigator({ cycleEnabled }: { cycleEnabled: boolean }) {
  const { tabs, active, select } = useTabs(cycleEnabled);
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View
        testID="tab-content"
        style={{ flex: 1, paddingBottom: TAB_BAR_HEIGHT + TAB_BAR_BOTTOM }}
      >
        {active === "settings" ? (
          <SettingsScreen />
        ) : active === "planner" ? (
          <PlannerScreen />
        ) : active === "head" ? (
          <HeadScreen />
        ) : active === "today" ? (
          <TodayScreen
            onOpenPlanner={() => {
              select("planner");
            }}
            onOpenCycle={
              cycleEnabled
                ? () => {
                    select("cycle");
                  }
                : undefined
            }
          />
        ) : (
          <CycleScreen />
        )}
      </View>
      <TabBar tabs={tabs} active={active} onSelect={select} />
    </View>
  );
}
