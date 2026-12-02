import { StyleSheet, Text, type TextProps } from "react-native";

import { colors, fontSizes, fonts } from "./theme";

type Variant = "body" | "title";

const fontFamilies = { body: fonts.body, title: fonts.heading } as const;

/** Body weights that have a font file of their own. */
const bodyWeights: Record<string, string> = {
  "600": fonts.bodySemiBold,
  "700": fonts.bodyBold,
  bold: fonts.bodyBold,
};

/** Text with the theme; font size follows the system setting. */
export function AppText({
  variant = "body",
  style,
  ...rest
}: TextProps & { variant?: Variant }) {
  const bodyFamily =
    variant === "body"
      ? bodyWeights[String(StyleSheet.flatten(style)?.fontWeight)]
      : undefined;
  return (
    <Text
      {...rest}
      style={[
        {
          color: colors.text,
          fontSize: fontSizes[variant],
          fontFamily: fontFamilies[variant],
        },
        style,
        // The file is the weight; a weight on top would embolden it again.
        bodyFamily ? { fontFamily: bodyFamily, fontWeight: "normal" } : null,
      ]}
    />
  );
}
