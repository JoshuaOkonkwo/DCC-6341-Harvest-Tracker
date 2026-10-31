import { StyleSheet, View, type ViewProps } from "react-native";

import { Palette } from "@/constants/palette";

// Everyday card from ui-spec.md, section 4.
export function Card({ style, ...props }: ViewProps) {
  return <View style={[styles.card, style]} {...props} />;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: 16,
    gap: 12,
  },
});
