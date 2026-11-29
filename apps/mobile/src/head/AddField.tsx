import type { ComponentRef, Ref } from "react";
import { Pressable, TextInput, View } from "react-native";

import { t } from "../i18n";
import { Icon } from "../ui/Icon";
import { colors, MIN_TOUCH_TARGET, radii, spacing } from "../ui/theme";

/** The round button with the plus; the name is "Add". */
function AddButton(props: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("head.add.submit")}
      onPress={props.onPress}
      style={{
        width: MIN_TOUCH_TARGET,
        height: MIN_TOUCH_TARGET,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: radii.pill,
        backgroundColor: colors.text,
      }}
    >
      <Icon name="plus" size={20} color={colors.surface} />
    </Pressable>
  );
}

/**
 * A pill field with a round add button inside it. The field and the button
 * are named by `label`; the button is named "Add" as ever.
 */
export function AddField(props: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  /** Keep the field focused after Enter, for one title after another. */
  keepFocus?: boolean;
  inputRef?: Ref<ComponentRef<typeof TextInput>>;
}) {
  const { label, value, onChange, onSubmit, keepFocus, inputRef } = props;
  const keep = keepFocus
    ? ({
        submitBehavior: "submit",
        // react-native-web ignores submitBehavior and blurs on Enter.
        blurOnSubmit: false,
      } as const)
    : {};
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.sm,
        minHeight: 52,
        paddingLeft: spacing.md,
        paddingRight: spacing.xs,
        borderRadius: radii.pill,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
      }}
    >
      <TextInput
        ref={inputRef}
        {...keep}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        onSubmitEditing={onSubmit}
        returnKeyType="done"
        style={{
          flex: 1,
          minWidth: 0,
          minHeight: MIN_TOUCH_TARGET,
          color: colors.text,
        }}
      />
      <AddButton onPress={onSubmit} />
    </View>
  );
}
