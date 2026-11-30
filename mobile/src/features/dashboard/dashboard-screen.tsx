import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { PageHeader } from "@/components/ui/page-header";
import { Screen } from "@/components/ui/screen";
import { SectionHeader } from "@/components/ui/section-header";
import { Palette } from "@/constants/palette";

import { useDashboard } from "./useDashboard";
import { LatestHarvestCard } from "./latest-harvest-card";
import { WeeklyYieldCard } from "./weekly-yield-card";
import { RecentActivity, type ActivityRow } from "./garden-snapshot-card";
import { CommunityCard } from "./community-card";
import { thisWeek } from "./format";

type Props = {
  onCreateGarden: () => void;
  onOpenGarden: (gardenId: string) => void;
  onOpenCommunity: (communityId: string) => void;
  onOpenOrganizations: () => void;
  // The planting a harvest belongs to, which lists its harvests.
  onOpenPlanting: (plantingId: string) => void;
  // Statistics on the harvests of these days, YYYY-MM-DD.
  onOpenYield: (range: { from: string; to: string }) => void;
};

// Home: the latest harvest beside this week's yield (with a bar for each day), the latest planting
// in each recently active garden, then an organization. Built from the shared kit, like every other tab.
export default function DashboardScreen({
  onCreateGarden,
  onOpenGarden,
  onOpenCommunity,
  onOpenOrganizations,
  onOpenPlanting,
  onOpenYield,
}: Props) {
  const { data, loading, refreshing, error, now, refresh } = useDashboard();
  const header = <PageHeader title="Home" />;

  if (!data) {
    return (
      <Screen header={header}>
        {loading ? (
          <LoadingNote label="Loading your dashboard…" />
        ) : (
          <LoadFailed message={error ?? "Unable to load your dashboard."} onRetry={refresh} />
        )}
      </Screen>
    );
  }

  const hasGarden = data.gardenCount > 0;
  // Someone with neither a garden nor an organization only has getting started to look at.
  const hasNothing = !hasGarden && !data.community;
  const latestHarvest = data.latestHarvest;
  const community = data.community;
  // The latest planting in each recently active garden, each opening the planting. Before anything's
  // been recorded, the newest garden instead.
  const activity: ActivityRow[] = data.recentPlantings.length
    ? data.recentPlantings.map((planting) => {
        const name = planting.variety
          ? `${planting.cropName} (${planting.variety})`
          : planting.cropName;
        return {
          id: planting.id,
          title: name,
          detail: `${planting.bedName}, ${planting.gardenName}`,
          accessibilityLabel: `Open ${name} in ${planting.bedName}, ${planting.gardenName}`,
          onPress: () => onOpenPlanting(planting.id),
        };
      })
    : data.gardenSnapshot
      ? [
          {
            id: data.gardenSnapshot.id,
            title: data.gardenSnapshot.name,
            detail: `${data.gardenSnapshot.plantCount} current ${
              data.gardenSnapshot.plantCount === 1 ? "planting" : "plantings"
            }`,
            accessibilityLabel: `Open ${data.gardenSnapshot.name}`,
            onPress: () => onOpenGarden(data.gardenSnapshot!.id),
          },
        ]
      : [];

  return (
    <Screen header={header} refresh={[{ refresh, refreshing }]}>
      {/* A refresh that failed. What's shown is from before it. */}
      {error ? <LoadFailed message={error} onRetry={refresh} /> : null}

      {hasNothing ? (
        <Card style={styles.start}>
          <Text accessibilityRole="header" style={styles.startTitle}>
            No gardens yet
          </Text>
          <Text style={styles.startText}>
            Create a garden to track your plants and harvests here.
          </Text>
          <Button label="Create a garden" onPress={onCreateGarden} />
        </Card>
      ) : (
        <>
          {/* Only for someone who has harvested: a new gardener has nothing to see here. */}
          {latestHarvest ? (
            <View style={styles.tiles}>
              <LatestHarvestCard
                harvest={latestHarvest}
                now={now}
                onPress={() => onOpenPlanting(latestHarvest.plantingId)}
              />
              <WeeklyYieldCard
                totals={data.weeklyYield}
                days={data.dailyYield}
                onPress={() => onOpenYield(thisWeek(now))}
              />
            </View>
          ) : null}

          {activity.length ? (
            <View>
              <SectionHeader
                title={data.recentPlantings.length ? "Recent activity" : "Your newest garden"}
              />
              <RecentActivity rows={activity} />
            </View>
          ) : null}

          {data.gardenSnapshot ? null : (
            <Card style={styles.start}>
              <Text accessibilityRole="header" style={styles.startTitle}>
                Start a garden of your own
              </Text>
              <Text style={styles.startText}>
                Track your own plants and harvests alongside your organization’s.
              </Text>
              <Button label="Create a garden" onPress={onCreateGarden} />
            </Card>
          )}

          {community ? (
            <View>
              <SectionHeader
                title={data.organizationCount === 1 ? "Your organization" : "Organizations"}
                link={
                  data.organizationCount > 1
                    ? {
                        label: `See all ${data.organizationCount}`,
                        accessibilityLabel: `See all ${data.organizationCount} organizations`,
                        onPress: onOpenOrganizations,
                      }
                    : undefined
                }
              />
              <CommunityCard
                community={community}
                now={now}
                onPress={() => onOpenCommunity(community.id)}
              />
            </View>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: "row", flexWrap: "wrap", alignItems: "stretch", gap: 12 },
  start: { gap: 8 },
  startTitle: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  startText: { color: Palette.secondaryText, fontSize: 13, lineHeight: 19 },
});
