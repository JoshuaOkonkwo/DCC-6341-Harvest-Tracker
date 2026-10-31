import { StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";

// Says that something worked: green with dark-green text and a check, never color alone. See
// ui-spec.md, section 1. Screen readers announce it without interrupting.
export function SuccessNote({ message }: { message: string }) {
  return (
    <View accessible accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.note}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.mark}
      >
        <Text style={styles.markGlyph}>✓</Text>
      </View>
      <Text style={styles.message}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  note: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: Palette.selectedGreen,
    borderRadius: 12,
    padding: 12,
  },
  mark: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Palette.actionGreen,
    alignItems: "center",
    justifyContent: "center",
  },
  markGlyph: { color: Palette.white, fontSize: 11, fontWeight: "700", lineHeight: 14 },
  message: { flex: 1, color: Palette.deepGreen, fontSize: 13, lineHeight: 19 },
});
