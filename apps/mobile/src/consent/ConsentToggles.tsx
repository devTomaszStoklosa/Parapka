import { View } from "react-native";

import { t } from "../i18n";
import { Option } from "../onboarding/controls";
import { loadContent } from "../cycle/content";
import { AppText } from "../ui/AppText";
import { Card } from "../ui/Card";
import { spacing } from "../ui/theme";
import type { ConsentCategory, ConsentStates } from "./consent-model";

/** An example hint from the content library, in the neutral form (no new template). */
function HintPreview() {
  const example = loadContent()?.hintTemplates.entries[0];
  if (!example) return null;
  return (
    <Card tone="personBTint">
      <AppText>{t("consent.hintPreview")}</AppText>
      <AppText style={{ fontWeight: "700" }}>{example.text.neutral}</AppText>
    </Card>
  );
}

/** Every category with what the partner will see, and its switch. */
export function ConsentToggles({
  categories,
  states,
  onChange,
}: {
  categories: readonly ConsentCategory[];
  states: ConsentStates;
  onChange: (category: ConsentCategory, enabled: boolean) => void;
}) {
  return (
    <View style={{ gap: spacing.md }}>
      {categories.map((category) => (
        <Card key={category}>
          <View style={{ gap: spacing.sm }}>
            <Option
              multiple
              label={t(`consent.categories.${category}.title`)}
              selected={states[category]}
              onPress={() => {
                onChange(category, !states[category]);
              }}
            />
            <AppText>{t(`consent.categories.${category}.description`)}</AppText>
            {category === "CYCLE_HINTS" && states[category] && <HintPreview />}
          </View>
        </Card>
      ))}
    </View>
  );
}
