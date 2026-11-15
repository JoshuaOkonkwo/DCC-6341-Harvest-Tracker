import { Ionicons } from "@react-native-vector-icons/ionicons";
import type { ComponentProps } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";

import { Palette } from "@/constants/palette";

type ButtonProps = {
  label: string;
  // Names what the button acts on when its label alone is ambiguous, e.g. "Remove Sam Chen".
  accessibilityLabel?: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "destructive";
  loading?: boolean;
  disabled?: boolean;
  // An Ionicons icon before the label, such as "person-add-outline".
  icon?: ComponentProps<typeof Ionicons>["name"];
};

// Sizes and colors follow ui-spec.md, section 3. A busy or disabled button ignores presses.
export function Button({
  label,
  accessibilityLabel,
  onPress,
  variant = "primary",
  loading,
  disabled,
  icon,
}: ButtonProps) {
  const inactive = Boolean(loading || disabled);
  const primary = variant === "primary";
  const labelColor =
    variant === "primary"
      ? Palette.white
      : variant === "destructive"
        ? Palette.destructive
        : Palette.deepGreen;

  return (
    <Pressable
      accessibilityRole="button"
      // An icon's glyph would otherwise be read out as part of the name.
      accessibilityLabel={accessibilityLabel ?? (icon ? label : undefined)}
      accessibilityState={{ disabled: inactive, busy: Boolean(loading) }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        primary ? styles.primary : styles.quiet,
        variant === "destructive" && styles.destructive,
        inactive && styles.inactive,
        pressed && styles.pressed,
      ]}
    >
      {loading ? <ActivityIndicator color={labelColor} size="small" /> : null}
      {icon && !loading ? <Ionicons name={icon} size={18} color={labelColor} /> : null}
      <Text style={[primary ? styles.primaryLabel : styles.quietLabel, { color: labelColor }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 16,
  },
  primary: { minHeight: 56, backgroundColor: Palette.actionGreen },
  quiet: {
    minHeight: 48,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border,
  },
  destructive: { borderColor: Palette.errorBorder },
  inactive: { opacity: 0.55 },
  pressed: { opacity: 0.8 },
  primaryLabel: { fontSize: 16, fontWeight: "700" },
  quietLabel: { fontSize: 14, fontWeight: "600" },
});
