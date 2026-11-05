import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@react-native-vector-icons/ionicons";

import { LinkCard } from "@/components/ui/link-card";
import type { DashboardSummary } from "./types";

type Props = {
  community: NonNullable<DashboardSummary["community"]>;
  onPress: () => void;
};

export function CommunityCard({ community, onPress }: Props) {
  return (
    <LinkCard label={`Open ${community.name} community`} onPress={onPress}>
      <View style={styles.row}>
        <View style={styles.icon}>
          <Ionicons name="people-outline" size={23} color="#FFFFFF" />
        </View>

        <View style={styles.content}>
          <Text accessibilityRole="header" style={styles.name}>
            {community.name}
          </Text>

          <Text style={styles.description}>Your growing community</Text>
        </View>

        <Ionicons name="chevron-forward" size={18} color="#173C2C" />
      </View>

      <View style={styles.footer}>
        <Text style={styles.counts}>
          {community.memberCount} members · {community.gardenCount} gardens
        </Text>

        <Text style={styles.badge}>Member</Text>
      </View>
    </LinkCard>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  icon: {
    backgroundColor: "#397658",
    borderRadius: 13,
    padding: 10,
  },
  content: {
    flex: 1,
  },
  name: {
    color: "#173C2C",
    fontWeight: "700",
    fontSize: 16,
  },
  description: {
    color: "#637C6E",
    fontSize: 12,
    marginTop: 3,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginTop: 5,
  },
  counts: {
    flex: 1,
    color: "#637C6E",
    fontSize: 12,
  },
  badge: {
    color: "#173C2C",
    backgroundColor: "#D9ECD8",
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 5,
    overflow: "hidden",
    fontSize: 11,
    fontWeight: "600",
  },
});
