import { StyleSheet, Text, View } from "react-native";

import { automaticColor, colorOf } from "@/constants/card-colors";
import { Palette } from "@/constants/palette";

// The colour a garden shows: the one picked for it, or one worked out from its id until someone
// picks one.
export function gardenColor(garden: { id: string; color: string | null }) {
  return colorOf(garden.color ?? automaticColor(garden.id));
}

// Up to two initials from a name: "Back yard" is "BY", "Herbs" is "H".
export function initialsOf(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? "")
    .join("")
    .toUpperCase();
}

// A garden's rounded square: its initials in white on its colour. Decorative, since the name is
// always written beside it.
export function GardenSquare({
  garden,
  size = 44,
}: {
  garden: { id: string; name: string; color: string | null };
  size?: number;
}) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={`garden-square-${garden.id}`}
      style={[
        styles.square,
        {
          width: size,
          height: size,
          borderRadius: size * 0.27,
          backgroundColor: gardenColor(garden),
        },
      ]}
    >
      <Text style={[styles.initials, { fontSize: size * 0.36 }]}>{initialsOf(garden.name)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  square: { alignItems: "center", justifyContent: "center" },
  initials: { color: Palette.white, fontWeight: "700" },
});
