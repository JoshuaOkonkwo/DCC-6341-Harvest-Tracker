import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";

// Shown while something loads. Screen readers are told what is loading.
export function LoadingNote({ label }: { label: string }) {
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityLiveRegion="polite"
      style={styles.note}
    >
      <ActivityIndicator color={Palette.actionGreen} />
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  note: {
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  label: { color: Palette.secondaryText, fontSize: 14 },
});
