import { Pressable, StyleSheet, Text } from "react-native";

import { Palette } from "@/constants/palette";

const SIZE = 32;

// A round × for taking something off a class. It asks for confirmation elsewhere; this only starts
// it. The touch area is 44 points, like every control.
export function RemoveButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={(44 - SIZE) / 2}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Text style={styles.cross}>×</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    backgroundColor: Palette.errorSurface,
    borderWidth: 1,
    borderColor: Palette.errorBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { backgroundColor: Palette.errorBorder },
  cross: { color: Palette.destructive, fontSize: 20, fontWeight: "700", lineHeight: 22 },
});
