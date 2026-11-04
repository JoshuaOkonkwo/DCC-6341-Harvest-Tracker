import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";

// Label-and-value rows, such as "Planted   Mar 15, 2025", for the details of one record.
export function FactList({ children }: { children: ReactNode }) {
  return <View style={styles.list}>{children}</View>;
}

export function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.fact}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8 },
  fact: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  label: { color: Palette.secondaryText, fontSize: 14 },
  value: {
    flexShrink: 1,
    color: Palette.forest,
    fontSize: 14,
    fontWeight: "500",
    textAlign: "right",
  },
});
