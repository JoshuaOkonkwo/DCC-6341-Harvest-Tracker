import { StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";

// An error with an icon and words, never color alone. See ui-spec.md, section 5.
export function ErrorNote({ message }: { message: string }) {
  return (
    <View accessible accessibilityRole="alert" style={styles.note}>
      {/* The words carry the meaning, so a screen reader skips the icon. */}
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.icon}
      >
        <Text style={styles.iconMark}>!</Text>
      </View>
      <Text style={styles.message}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  note: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: Palette.errorSurface,
    borderColor: Palette.errorBorder,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  icon: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Palette.errorOutline,
    alignItems: "center",
    justifyContent: "center",
  },
  iconMark: { color: Palette.white, fontSize: 12, fontWeight: "700", lineHeight: 14 },
  message: { flex: 1, color: Palette.errorText, fontSize: 13, lineHeight: 19 },
});
