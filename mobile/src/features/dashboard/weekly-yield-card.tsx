import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@react-native-vector-icons/ionicons";

import { Card } from "@/components/ui/card";
import type { YieldTotal } from "./types";

type Props = {
  totals: YieldTotal[];
};

export function WeeklyYieldCard({ totals }: Props) {
  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <View style={styles.icon}>
          <Ionicons name="bar-chart-outline" size={18} color="#79571D" />
        </View>

        <Text style={styles.period}>This week</Text>
      </View>

      <Text accessibilityRole="header" style={styles.title}>
        Yield
      </Text>

      {totals.length === 0 ? (
        <Text style={styles.empty}>No yield logged this week.</Text>
      ) : (
        totals.map((total) => (
          <View key={total.unit} style={styles.total}>
            <Text style={styles.quantity}>
              {total.quantity.toLocaleString(undefined, {
                maximumFractionDigits: 2,
              })}
            </Text>

            <Text style={styles.description}>{total.unit} yield</Text>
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
    backgroundColor: "#E7F1F5",
    padding: 7,
    borderRadius: 10,
  },
  period: {
    color: "#79571D",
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
