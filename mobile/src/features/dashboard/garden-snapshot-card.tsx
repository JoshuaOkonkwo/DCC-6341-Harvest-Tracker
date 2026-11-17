import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@react-native-vector-icons/ionicons";

import { LinkCard } from "@/components/ui/link-card";
import type { DashboardSummary } from "./types";

type Props = {
  garden: NonNullable<DashboardSummary["gardenSnapshot"]>;
  gardenCount: number;
  onPress: () => void;
};

export function GardenSnapshotCard({ garden, gardenCount, onPress }: Props) {
  return (
    <LinkCard label={`Open ${garden.name}`} onPress={onPress}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>
          Garden snapshot
        </Text>

        <Text style={styles.badge}>
          {gardenCount} {gardenCount === 1 ? "garden" : "gardens"}
        </Text>
      </View>

      <View style={styles.row}>
        <View style={styles.icon}>
          <Ionicons name="leaf-outline" size={22} color="#397658" />
        </View>

        <View style={styles.content}>
          <Text style={styles.name}>{garden.name}</Text>

          <Text style={styles.description}>
            {garden.plantCount} {garden.plantCount === 1 ? "active planting" : "active plantings"}
          </Text>
        </View>

        <Text style={styles.open}>Open</Text>
        <Ionicons name="chevron-forward" size={17} color="#173C2C" />
      </View>
    </LinkCard>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  title: {
    flex: 1,
    color: "#173C2C",
    fontSize: 16,
    fontWeight: "700",
  },
  badge: {
    color: "#173C2C",
    backgroundColor: "#D9ECD8",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    overflow: "hidden",
    fontSize: 11,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 5,
  },
  icon: {
    padding: 10,
    borderRadius: 13,
    backgroundColor: "#D9ECD8",
  },
  content: {
    flex: 1,
  },
  name: {
    color: "#173C2C",
    fontSize: 16,
    fontWeight: "700",
  },
  description: {
    color: "#637C6E",
    fontSize: 12,
    marginTop: 3,
  },
  open: {
    color: "#173C2C",
    fontSize: 12,
    fontWeight: "600",
  },
});
