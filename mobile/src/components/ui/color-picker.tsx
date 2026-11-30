import { Pressable, StyleSheet, Text, View } from "react-native";

import { CARD_COLORS, COLOR_KEYS, type CardColor } from "@/constants/card-colors";
import { Palette } from "@/constants/palette";

const SWATCH = 40;

type ColorPickerProps = {
  label: string;
  value: CardColor;
  onChange: (color: CardColor) => void;
};

// A row of round colour swatches from the card colours, the chosen one ringed and ticked so the
// choice never shows by colour alone. Screen readers hear a radio group of colour names. Used for a
// class's card and a garden's square.
export function ColorPicker({ label, value, onChange }: ColorPickerProps) {
  return (
    <View style={styles.group}>
      <Text style={styles.label}>{label}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.swatches}>
        {COLOR_KEYS.map((key) => {
          const selected = key === value;
          return (
            <Pressable
              key={key}
              accessibilityRole="radio"
              accessibilityLabel={CARD_COLORS[key].label}
              accessibilityState={{ selected }}
              hitSlop={4}
              onPress={() => onChange(key)}
              style={[
                styles.swatch,
                { backgroundColor: CARD_COLORS[key].color },
                selected && styles.selected,
              ]}
            >
              {selected ? <Text style={styles.check}>✓</Text> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  label: { color: Palette.forest, fontSize: 13, fontWeight: "600" },
  swatches: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  swatch: {
    width: SWATCH,
    height: SWATCH,
    borderRadius: SWATCH / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  selected: { borderWidth: 3, borderColor: Palette.forest },
  check: { color: Palette.white, fontSize: 16, fontWeight: "700" },
});
