import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@react-native-vector-icons/ionicons";

import { LinkCard } from "@/components/ui/link-card";
import { formatHarvestQuantity } from "./format";
import type { YieldTotal } from "./types";

type Props = {
  totals: YieldTotal[];
  // Opens Statistics on this week's harvests.
  onPress: () => void;
};

// This week's yield, Sunday to today. Shown only to someone who has harvested before, so an empty
// week is worth saying.
export function WeeklyYieldCard({ totals, onPress }: Props) {
  return (
    <LinkCard
      label="This week's yield. Open it in Statistics"
      onPress={onPress}
      style={styles.card}
    >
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
        <Text style={styles.empty}>Nothing harvested yet this week.</Text>
      ) : (
        totals.map((total) => (
          <View key={total.unit} style={styles.total}>
            <Text style={styles.quantity}>{formatHarvestQuantity(total.quantity)}</Text>

            <Text style={styles.description}>{total.unit}</Text>
          </View>
        ))
      )}
    </LinkCard>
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
