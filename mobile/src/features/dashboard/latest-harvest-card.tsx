import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@react-native-vector-icons/ionicons";

import { LinkCard } from "@/components/ui/link-card";
import { formatDay, formatHarvestQuantity } from "./format";
import type { LatestHarvest } from "./types";

type Props = {
  harvest: LatestHarvest;
  now: Date;
  // Opens the planting, where its harvests are listed.
  onPress: () => void;
};

// The most recent harvest in the person's own gardens.
export function LatestHarvestCard({ harvest, now, onPress }: Props) {
  const crop = harvest.variety ? `${harvest.cropName} (${harvest.variety})` : harvest.cropName;
  const when = formatDay(harvest.harvestedOn, now);

  return (
    <LinkCard
      label={`Latest harvest: ${crop}, ${when}. Open its harvests`}
      onPress={onPress}
      style={styles.card}
    >
      <View style={styles.header}>
        <View style={styles.icon}>
          <Ionicons name="leaf-outline" size={18} color="#397658" />
        </View>

        <Text style={styles.period}>{when}</Text>
      </View>

      <Text accessibilityRole="header" style={styles.title}>
        Latest harvest
      </Text>

      <View style={styles.total}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} style={styles.quantity}>
          {formatHarvestQuantity(harvest.quantity)} {harvest.unit}
        </Text>
        <Text style={styles.description} numberOfLines={2}>
          {crop}
        </Text>
      </View>

      <Text style={styles.place} numberOfLines={1}>
        {harvest.gardenName}, {harvest.bedName}
      </Text>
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
  place: {
    color: "#637C6E",
    fontSize: 12,
  },
});
