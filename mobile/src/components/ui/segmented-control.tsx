import { Pressable, StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";

type SegmentedControlProps<T extends string> = {
  // What is being switched, for screen readers, such as "Chart".
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
};

// Switches between two or three views of the same thing, such as harvests and growth, or a running
// total and per-day bars. Use it only for that, so it always means "same content, shown another
// way"; pick from more options, or filter, with chips (OptionPicker). The chosen segment is a white
// tile with bold text, so the choice never shows by color alone. Screen readers hear a radio group.
// Same props as the segmented control on feat/ux-changes, so the two merge.
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
}: SegmentedControlProps<T>) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.track}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ checked: selected }}
            // The track is 36 points tall. The touch area is 44, like every control.
            hitSlop={{ top: 4, bottom: 4 }}
            onPress={() => onChange(option.value)}
            style={[styles.segment, selected && styles.selected]}
          >
            <Text style={[styles.label, selected && styles.selectedLabel]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: "row",
    padding: 2,
    borderRadius: 10,
    backgroundColor: Palette.selectedGreen,
  },
  segment: {
    flex: 1,
    minHeight: 32,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
  },
  selected: {
    backgroundColor: Palette.white,
    shadowColor: Palette.forest,
    shadowOpacity: 0.12,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  label: { color: Palette.forest, fontSize: 14 },
  selectedLabel: { fontWeight: "600" },
});
