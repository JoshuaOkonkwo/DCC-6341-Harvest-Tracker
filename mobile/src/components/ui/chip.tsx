import { Pressable, StyleSheet, Text } from "react-native";

import { Palette } from "@/constants/palette";

type ChipProps = {
  label: string;
  onPress: () => void;
  // A chip chosen from a set ("radio"), or one that just does something, like filling a field
  // ("button").
  role?: "radio" | "button";
  selected?: boolean;
  // Names what the chip does when its label alone isn't enough, e.g. "Use Tomato".
  accessibilityLabel?: string;
};

// A pill-shaped choice or suggestion, 44 px tall so it's easy to tap. A selected chip is filled
// pale green with a bold label, so the choice never shows by color alone.
export function Chip({ label, onPress, role = "button", selected, accessibilityLabel }: ChipProps) {
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={role === "radio" ? { checked: Boolean(selected) } : undefined}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        selected && styles.selected,
        pressed && !selected && styles.pressed,
      ]}
    >
      <Text style={[styles.label, selected && styles.selectedLabel]}>{label}</Text>
    </Pressable>
  );
}

// The chip's look, for a chip that holds more than a label (such as a clear button).
export const chipStyles = StyleSheet.create({
  chip: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.white,
  },
  selected: { backgroundColor: Palette.selectedGreen, borderColor: Palette.actionGreen },
  label: { color: Palette.secondaryText, fontSize: 13, fontWeight: "500" },
  selectedLabel: { color: Palette.deepGreen, fontWeight: "700" },
});

const styles = StyleSheet.create({
  ...chipStyles,
  pressed: { backgroundColor: Palette.paleGreen },
});
