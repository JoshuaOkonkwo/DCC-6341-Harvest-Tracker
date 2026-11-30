import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@react-native-vector-icons/ionicons";

import { LinkCard } from "@/components/ui/link-card";
import { formatAgo } from "./format";
import type { DashboardOrganization, OrganizationActivity } from "./types";

type Props = {
  community: DashboardOrganization;
  now: Date;
  onPress: () => void;
};

// The organization the person was most recently active in, as it is for them: their role, the
// gardens they can work in or only view, and the last thing they recorded there.
export function CommunityCard({ community, now, onPress }: Props) {
  const role = community.isOwner ? "Owner" : community.roleName;

  return (
    <LinkCard label={`Open ${community.name}`} onPress={onPress}>
      <View style={styles.row}>
        {/* The organization's logo when it has one; the name is written beside it. */}
        <View
          style={styles.icon}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {community.logoUrl ? (
            <Image
              testID="community-logo"
              source={{ uri: community.logoUrl }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={150}
            />
          ) : (
            <Ionicons name="people-outline" size={23} color="#FFFFFF" />
          )}
        </View>

        <View style={styles.content}>
          <Text accessibilityRole="header" style={styles.name}>
            {community.name}
          </Text>

          <Text style={styles.description}>
            {community.memberCount === 1 ? "1 member" : `${community.memberCount} members`}
          </Text>
        </View>

        <Text style={styles.badge}>{role}</Text>
        <Ionicons name="chevron-forward" size={18} color="#173C2C" />
      </View>

      <Text style={styles.detail}>{gardensText(community)}</Text>

      {community.lastActivity ? (
        <Text style={styles.detail}>{activityText(community.lastActivity, now)}</Text>
      ) : null}
    </LinkCard>
  );
}

function gardens(count: number) {
  return count === 1 ? "1 garden" : `${count} gardens`;
}

function gardensText({ workGardenCount, viewOnlyGardenCount }: DashboardOrganization) {
  if (workGardenCount === 0 && viewOnlyGardenCount === 0) return "No gardens open to you yet";
  if (workGardenCount === 0) return `${gardens(viewOnlyGardenCount)}, view only`;
  const work = `${gardens(workGardenCount)} you can work in`;
  return viewOnlyGardenCount === 0 ? work : `${work}, ${viewOnlyGardenCount} view only`;
}

const DID: Record<OrganizationActivity["kind"], (crop: string) => string> = {
  planting: (crop) => `You planted ${crop}`,
  observation: (crop) => `You checked on ${crop}`,
  harvest: (crop) => `You harvested ${crop}`,
  stage: (crop) => `You marked a growth stage on ${crop}`,
};

function activityText(activity: OrganizationActivity, now: Date) {
  return `${DID[activity.kind](activity.cropName)} ${formatAgo(activity.at, now)}.`;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  icon: {
    width: 43,
    height: 43,
    backgroundColor: "#397658",
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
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
  detail: {
    color: "#637C6E",
    fontSize: 13,
    lineHeight: 18,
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
