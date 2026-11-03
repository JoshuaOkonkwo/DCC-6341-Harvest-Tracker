import type { ReactNode } from "react";
import { Pressable, StyleSheet } from "react-native";

import { Palette } from "@/constants/palette";

type LinkCardProps = {
  // What a screen reader says, for example "Open Back yard".
  label: string;
  onPress: () => void;
  testID?: string;
  children: ReactNode;
};

// A card that opens something when pressed. It looks like the everyday card in ui-spec.md,
// section 4, with a subtle press state.
export function LinkCard({ label, onPress, testID, children }: LinkCardProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: 16,
    gap: 8,
  },
  pressed: { backgroundColor: Palette.paleGreen },
});
