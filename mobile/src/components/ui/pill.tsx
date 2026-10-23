import { StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";

type PillProps = { label: string; tone?: "green" | "quiet" | "warning" };

// A status or role label. The label is always written out, so color is never the only cue.
export function Pill({ label, tone = "green" }: PillProps) {
  return (
    <View style={[styles.pill, styles[tone]]}>
      <Text style={[styles.label, tone === "warning" && styles.warningLabel]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { alignSelf: "flex-start", borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3 },
  green: { backgroundColor: Palette.selectedGreen },
  quiet: { backgroundColor: Palette.paleGreen },
  warning: { backgroundColor: Palette.warningSurface },
  label: { color: Palette.deepGreen, fontSize: 11, fontWeight: "700" },
  warningLabel: { color: Palette.warningText },
});
