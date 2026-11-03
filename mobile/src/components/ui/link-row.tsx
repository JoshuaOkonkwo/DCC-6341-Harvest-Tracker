import { Ionicons } from "@react-native-vector-icons/ionicons";
import { Children, Fragment, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";

type LinkRowProps = {
  label: string;
  // A short value shown before the chevron, e.g. a count.
  value?: string;
  onPress: () => void;
};

// One row of a grouped settings list: a label, an optional value, and a chevron, opening another
// page when pressed. Put rows in a LinkGroup.
export function LinkRow({ label, value, onPress }: LinkRowProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}, ${value}` : label}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Text style={styles.label}>{label}</Text>
      {value ? <Text style={styles.value}>{value}</Text> : null}
      <Ionicons name="chevron-forward" size={18} color={Palette.subtleIcon} />
    </Pressable>
  );
}

// Rows on one white card, with hairline dividers between them, like a settings page. Rows left out
// (null) take no divider.
export function LinkGroup({ children }: { children: ReactNode }) {
  const rows = Children.toArray(children);
  return (
    <View style={styles.group}>
      {rows.map((row, index) => (
        <Fragment key={index}>
          {index > 0 ? <View style={styles.divider} /> : null}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 52,
    paddingHorizontal: 16,
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: Palette.border, marginLeft: 16 },
  pressed: { backgroundColor: Palette.paleGreen },
  label: { flex: 1, color: Palette.forest, fontSize: 14, fontWeight: "500" },
  value: { color: Palette.secondaryText, fontSize: 14 },
});
