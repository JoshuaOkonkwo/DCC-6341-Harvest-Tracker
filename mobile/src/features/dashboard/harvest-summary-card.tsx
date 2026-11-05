import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@react-native-vector-icons/ionicons";

import { Card } from "@/components/ui/card";
import type { HarvestTotal } from "./types";

type Props = {
  harvests: HarvestTotal[];
};

export function HarvestSummaryCard({ harvests }: Props) {
  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <View style={styles.icon}>
          <Ionicons name="leaf-outline" size={18} color="#397658" />
        </View>

        <Text style={styles.period}>Today</Text>
      </View>

      <Text accessibilityRole="header" style={styles.title}>
        Harvests
      </Text>

      {harvests.length === 0 ? (
        <Text style={styles.empty}>No harvests logged today.</Text>
      ) : (
        harvests.map((harvest) => (
          <View key={JSON.stringify([harvest.cropName, harvest.unit])} style={styles.total}>
            <Text style={styles.quantity}>
              {harvest.quantity.toLocaleString(undefined, {
                maximumFractionDigits: 2,
              })}
            </Text>

            <Text style={styles.description}>
              {harvest.unit} · {harvest.cropName}
            </Text>
          </View>
        ))
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    minWidth: 140,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  icon: {
    backgroundColor: "#D9ECD8",
    padding: 7,
    borderRadius: 10,
  },
  period: {
    color: "#397658",
    fontSize: 11,
  },
  title: {
    color: "#173C2C",
    fontSize: 14,
    fontWeight: "600",
  },
  total: {
    gap: 3,
  },
  quantity: {
    color: "#173C2C",
    fontSize: 25,
  },
  description: {
    color: "#637C6E",
    fontSize: 12,
  },
  empty: {
    color: "#637C6E",
    fontSize: 13,
    lineHeight: 18,
  },
});
