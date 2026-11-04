import { StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";

import { Chip } from "./chip";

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
  const description = options.find((option) => option.value === value)?.description;

  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.group}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.options}>
        {options.map((option) => (
          <Chip
            key={option.value}
            role="radio"
            label={option.label}
            selected={option.value === value}
            onPress={() => onChange(option.value)}
          />
        ))}
      </View>
      {description ? <Text style={styles.description}>{description}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  label: { color: Palette.forest, fontSize: 13, fontWeight: "600" },
  options: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  description: { color: Palette.secondaryText, fontSize: 12, lineHeight: 17 },
});
