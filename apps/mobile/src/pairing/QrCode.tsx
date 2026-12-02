import { useMemo } from "react";
import { View } from "react-native";

import { t } from "../i18n";
import { colors, radii } from "../ui/theme";
import { qrMatrix } from "./invitation-link";

export const CELL = 4;
/** Empty modules around the code, so scanners find its edges. */
export const QUIET_ZONE = 4;

/** The QR code of `link` in a white framed card, drawn with squares of `View` (no SVG). */
export function QrCode({ link }: { link: string }) {
  const matrix = useMemo(() => qrMatrix(link), [link]);
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={t("pairing.invitation.qrLabel")}
      style={{
        alignSelf: "center",
        padding: QUIET_ZONE * CELL,
        backgroundColor: "#FFFFFF",
        borderWidth: 1,
        borderColor: colors.borderSubtle,
        borderRadius: radii.field,
      }}
    >
      {matrix.map((row, y) => (
        <View key={y} style={{ flexDirection: "row" }}>
          {row.map((dark, x) => (
            <View
              key={x}
              style={{
                width: CELL,
                height: CELL,
                backgroundColor: dark ? "#000000" : "#FFFFFF",
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}
