import type { ReactNode } from "react";
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from "react-native";

import { Palette } from "@/constants/palette";

type LinkCardProps = {
  // What a screen reader says, for example "Open Back yard".
  label: string;
  onPress: () => void;
  testID?: string;
  // Layout around the card, such as flex in a row of cards.
  style?: StyleProp<ViewStyle>;
  // Stops it opening, such as while its list is being edited.
  disabled?: boolean;
  children: ReactNode;
};

// A card that opens something when pressed. It looks like the everyday card in ui-spec.md,
// section 4, with a subtle press state.
export function LinkCard({ label, onPress, testID, style, disabled, children }: LinkCardProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={disabled ? { disabled: true } : undefined}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [styles.card, style, pressed && styles.pressed]}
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
