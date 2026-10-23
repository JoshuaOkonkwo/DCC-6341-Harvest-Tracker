import { Pressable, StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";

type Option<T extends string> = { value: T; label: string; description?: string };

type OptionPickerProps<T extends string> = {
  label: string;
  options: Option<T>[];
  value: T | undefined;
  onChange: (value: T) => void;
};

// One choice out of a few, shown as pills. Exposed as a radio group so a screen reader announces
// which one is selected.
export function OptionPicker<T extends string>({
  label,
  options,
  value,
  onChange,
}: OptionPickerProps<T>) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.group}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.options}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => onChange(option.value)}
              style={[styles.pill, selected && styles.selected]}
            >
              <Text style={[styles.pillLabel, selected && styles.selectedLabel]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {options.find((option) => option.value === value)?.description ? (
        <Text style={styles.description}>
          {options.find((option) => option.value === value)?.description}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  label: { color: Palette.forest, fontSize: 13, fontWeight: "600" },
  options: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pill: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.white,
  },
  selected: { backgroundColor: Palette.selectedGreen, borderColor: Palette.actionGreen },
  pillLabel: { color: Palette.secondaryText, fontSize: 13, fontWeight: "500" },
  selectedLabel: { color: Palette.deepGreen, fontWeight: "700" },
  description: { color: Palette.secondaryText, fontSize: 12, lineHeight: 17 },
});
