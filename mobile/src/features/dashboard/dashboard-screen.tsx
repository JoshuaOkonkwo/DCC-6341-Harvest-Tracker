import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Card } from "@/components/ui/card";

import { useDashboard } from "./useDashboard";
import { LatestHarvestCard } from "./latest-harvest-card";
import { WeeklyYieldCard } from "./weekly-yield-card";
import { GardenSnapshotCard } from "./garden-snapshot-card";
import { CommunityCard } from "./community-card";
import { thisWeek } from "./format";

type Props = {
  onCreateGarden: () => void;
  onOpenGarden: (gardenId: string) => void;
  onOpenCommunity: (communityId: string) => void;
  onOpenOrganizations: () => void;
  onOpenInsights: () => void;
  // The planting a harvest belongs to, which lists its harvests.
  onOpenPlanting: (plantingId: string) => void;
  // Statistics on the harvests of these days, YYYY-MM-DD.
  onOpenYield: (range: { from: string; to: string }) => void;
};

export default function DashboardScreen({
  onCreateGarden,
  onOpenGarden,
  onOpenCommunity,
  onOpenOrganizations,
  onOpenInsights,
  onOpenPlanting,
  onOpenYield,
}: Props) {
  const { data, loading, refreshing, error, now, refresh } = useDashboard();

  if (loading && !data) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color="#397658" />
        <Text style={styles.message}>Loading your dashboard…</Text>
      </SafeAreaView>
    );
  }

  if (!data) {
    return (
      <SafeAreaView style={styles.center}>
        <Text accessibilityRole="alert" style={styles.message}>
          {error ?? "Unable to load your dashboard."}
        </Text>

        <Pressable
          accessibilityRole="button"
          onPress={refresh}
          disabled={refreshing}
          style={styles.button}
        >
          <Text style={styles.buttonText}>{refreshing ? "Loading…" : "Try again"}</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const hasGarden = data.gardenCount > 0;
  // Someone with neither a garden nor an organization only has getting started to look at.
  const hasNothing = !hasGarden && !data.community;
  const latestHarvest = data.latestHarvest;
  const community = data.community;

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.screen}>
      <ScrollView
        // Room at the bottom for the tab bar, so the last card scrolls clear of it.
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, hasNothing && styles.emptyContent]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#397658" />
        }
      >
        {error && (
          <View accessibilityRole="alert" style={styles.error}>
            <Text style={styles.errorText}>{error}</Text>

            <Pressable
              accessibilityRole="button"
              onPress={refresh}
              disabled={refreshing}
              style={styles.retry}
            >
              <Text style={styles.link}>Retry</Text>
            </Pressable>
          </View>
        )}

        {hasNothing ? (
          <View style={styles.empty}>
            <Text accessibilityRole="header" style={styles.emptyTitle}>
              Start your first garden today
            </Text>

            <Text style={styles.emptyDescription}>
              Create a garden to track your plants, record harvests, and see your progress here.
            </Text>

            <Pressable accessibilityRole="button" onPress={onCreateGarden} style={styles.button}>
              <Text style={styles.buttonText}>Create a garden</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {/* Only for someone who has harvested: a new gardener has nothing to see here. */}
            {latestHarvest ? (
              <View>
                <View style={styles.sectionHeader}>
                  <Text accessibilityRole="header" style={styles.heading}>
                    Harvests
                  </Text>

                  <Pressable
                    accessibilityRole="button"
                    onPress={onOpenInsights}
                    style={styles.retry}
                  >
                    <Text style={styles.link}>View insights</Text>
                  </Pressable>
                </View>

                <View style={styles.metrics}>
                  <LatestHarvestCard
                    harvest={latestHarvest}
                    now={now}
                    onPress={() => onOpenPlanting(latestHarvest.plantingId)}
                  />
                  <WeeklyYieldCard
                    totals={data.weeklyYield}
                    onPress={() => onOpenYield(thisWeek(now))}
                  />
                </View>
              </View>
            ) : null}

            {data.gardenSnapshot ? (
              <GardenSnapshotCard
                garden={data.gardenSnapshot}
                gardenCount={data.gardenCount}
                onPress={() => onOpenGarden(data.gardenSnapshot!.id)}
              />
            ) : (
              <Card style={styles.start}>
                <Text accessibilityRole="header" style={styles.startTitle}>
                  Start a garden of your own
                </Text>
                <Text style={styles.startText}>
                  Track your own plants and harvests alongside your organization’s.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={onCreateGarden}
                  style={[styles.button, styles.startButton]}
                >
                  <Text style={styles.buttonText}>Create a garden</Text>
                </Pressable>
              </Card>
            )}

            {community ? (
              <View>
                <View style={styles.sectionHeader}>
                  <Text accessibilityRole="header" style={styles.heading}>
                    {data.organizationCount === 1 ? "Your organization" : "Organizations"}
                  </Text>

                  {data.organizationCount > 1 ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`See all ${data.organizationCount} organizations`}
                      onPress={onOpenOrganizations}
                      style={styles.retry}
                    >
                      <Text style={styles.link}>See all {data.organizationCount}</Text>
                    </Pressable>
                  ) : null}
                </View>

                <CommunityCard
                  community={community}
                  now={now}
                  onPress={() => onOpenCommunity(community.id)}
                />
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#F0F7EF",
  },
  center: {
    flex: 1,
    backgroundColor: "#F0F7EF",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 16,
  },
  content: {
    flexGrow: 1,
    width: "100%",
    maxWidth: 600,
    alignSelf: "center",
    paddingHorizontal: 22,
    paddingTop: 20,
    paddingBottom: 32,
    gap: 22,
  },
  emptyContent: {
    justifyContent: "center",
  },
  empty: {
    alignItems: "center",
    gap: 16,
    paddingVertical: 40,
  },
  emptyTitle: {
    color: "#173C2C",
    fontSize: 25,
    fontWeight: "700",
    textAlign: "center",
  },
  emptyDescription: {
    color: "#637C6E",
    fontSize: 15,
    lineHeight: 23,
    textAlign: "center",
    maxWidth: 320,
  },
  button: {
    backgroundColor: "#397658",
    borderRadius: 14,
    paddingHorizontal: 22,
    paddingVertical: 15,
    minHeight: 48,
  },
  buttonText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 15,
  },
  message: {
    color: "#637C6E",
    textAlign: "center",
    lineHeight: 21,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 8,
  },
  heading: {
    flex: 1,
    color: "#173C2C",
    fontSize: 18,
    fontWeight: "700",
  },
  metrics: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "stretch",
    gap: 12,
  },
  start: {
    gap: 8,
  },
  startTitle: {
    color: "#173C2C",
    fontSize: 16,
    fontWeight: "700",
  },
  startText: {
    color: "#637C6E",
    fontSize: 13,
    lineHeight: 19,
  },
  startButton: {
    alignSelf: "flex-start",
    marginTop: 4,
  },
  link: {
    color: "#397658",
    fontSize: 13,
    fontWeight: "600",
  },
  retry: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  error: {
    padding: 12,
    backgroundColor: "#FFF2E8",
    borderRadius: 12,
  },
  errorText: {
    color: "#80451F",
    fontSize: 13,
  },
});
