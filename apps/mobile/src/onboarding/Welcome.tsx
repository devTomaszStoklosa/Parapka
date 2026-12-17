import { View } from "react-native";
import Svg, { Path, Circle } from "react-native-svg";
import { t } from "../i18n";
import { colors, fonts, radii, spacing } from "../ui/theme";
import { AppText } from "../ui/AppText";

function Mark() {
  return (
    <Svg width={34} height={34} viewBox="21 22 66 66">
      <Path
        fill="#fff"
        d="M53 81C44 73 25 61 25 46a16 16 0 0 1 29-9 16 16 0 0 1 29 9c0 15-19 27-28 35a1.6 1.6 0 0 1-2 0"
      />
      <Path
        fill="#ffc5b0"
        d="M54 37a16 16 0 0 1 29 9c0 15-19 27-28 35l-1 .35Z"
      />
      <Circle cx={44} cy={48} r={4} fill="#362590" />
      <Circle cx={64} cy={48} r={4} fill="#362590" />
      <Path
        d="M45 58q9 10 18 0"
        fill="none"
        stroke="#362590"
        strokeWidth={4}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function Welcome({ invited }: { invited: boolean }) {
  return (
    <View
      style={{
        backgroundColor: colors.accent,
        borderRadius: radii.card,
        padding: spacing.md,
        gap: spacing.sm,
      }}
    >
      <View
        style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}
      >
        <Mark />
        <AppText
          style={{
            color: colors.onAccent,
            fontFamily: fonts.heading,
            fontSize: 21,
          }}
        >
          {t("home.title")}
        </AppText>
      </View>
      <AppText
        style={{
          color: colors.onAccent,
          fontFamily: fonts.heading,
          fontSize: 26,
        }}
      >
        {t(invited ? "android.invited" : "android.welcome")}
      </AppText>
      <AppText style={{ color: colors.onAccent }}>
        {t(invited ? "android.afterSetup" : "android.together")}
      </AppText>
    </View>
  );
}
