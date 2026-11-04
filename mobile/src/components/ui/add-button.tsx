import { Ionicons } from "@react-native-vector-icons/ionicons";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text } from "react-native";

import { Palette } from "@/constants/palette";

export type AddButtonProps = {
  // The short word on the pill, e.g. "New".
  label: string;
  // What a screen reader says, e.g. "Create organization".
  accessibilityLabel: string;
  onPress: () => void;
  // The icon before the word. A plus unless the pill does something other than add, such as "Scan".
  icon?: ComponentProps<typeof Ionicons>["name"];
};

// A compact "+ New" pill for adding to a list, placed beside the list's title where people look for
// it. Quieter than a primary button, because adding is rarely the main thing a list screen is for.
export function AddButton({ label, accessibilityLabel, onPress, icon = "add" }: AddButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={18} color={Palette.deepGreen} />
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 44,
    paddingLeft: 12,
    paddingRight: 16,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.white,
  },
  pressed: { backgroundColor: Palette.paleGreen },
  label: { color: Palette.deepGreen, fontSize: 14, fontWeight: "600" },
});
