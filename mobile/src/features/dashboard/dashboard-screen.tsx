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

import { useDashboard } from "./useDashboard";
import { DashboardHeader } from "./dashboard-header";
import { FocusCard } from "./focus-card";
import { HarvestSummaryCard } from "./harvest-summary-card";
import { WeeklyYieldCard } from "./weekly-yield-card";
import { GardenSnapshotCard } from "./garden-snapshot-card";
import { CommunityCard } from "./community-card";

type Props = {
  onCreateGarden: () => void;
  onOpenGarden: (gardenId: string) => void;
  onOpenCommunity: (communityId: string) => void;
  onOpenProfile: () => void;
  onOpenInsights: () => void;
};

export default function DashboardScreen({
  onCreateGarden,
  onOpenGarden,
  onOpenCommunity,
  onOpenProfile,
  onOpenInsights,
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

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, !hasGarden && styles.emptyContent]}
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

        {!hasGarden ? (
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
            <DashboardHeader
              firstName={data.profile.firstName}
              lastName={data.profile.lastName}
              now={now}
              onProfile={onOpenProfile}
            />

            <FocusCard />

            <View>
              <View style={styles.sectionHeader}>
                <Text accessibilityRole="header" style={styles.heading}>
                  Today at a glance
                </Text>

                <Pressable accessibilityRole="button" onPress={onOpenInsights} style={styles.retry}>
                  <Text style={styles.link}>View insights</Text>
                </Pressable>
              </View>

              <View style={styles.metrics}>
                <HarvestSummaryCard harvests={data.todayHarvests} />
                <WeeklyYieldCard totals={data.weeklyYield} />
              </View>
            </View>

            {data.gardenSnapshot && (
              <GardenSnapshotCard
                garden={data.gardenSnapshot}
                gardenCount={data.gardenCount}
                onPress={() => onOpenGarden(data.gardenSnapshot!.id)}
              />
            )}

            {data.community && (
              <CommunityCard
                community={data.community}
                onPress={() => onOpenCommunity(data.community!.id)}
              />
            )}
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
