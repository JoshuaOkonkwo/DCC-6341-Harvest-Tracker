import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Ionicons } from "@react-native-vector-icons/ionicons";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { PageHeader } from "@/components/ui/page-header";
import { Screen } from "@/components/ui/screen";
import { SectionHeader } from "@/components/ui/section-header";
import { Palette } from "@/constants/palette";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";

import { listGardens } from "./api";
import { GardenSquare } from "./garden-square";
import type { GardenListItem } from "./types";

const loadPage = (cursor?: string) => listGardens({ cursor });

// The gardens the person can see, grouped by owner: their own under "Your gardens", then each
// organization's under its name. Each is a row with its colour square, its name, and how many beds
// and unfinished plantings it has. Creating
// one is the header's action, or the empty state's main button when there are none yet. The header's
// Scan action opens a bed from its QR code, so someone at the bed doesn't have to find it in the list.
export function GardensScreen() {
  const router = useRouter();
  const gardens = usePagedResource(loadPage);
  useRefreshOnFocus(gardens.reload);
  const create = () => router.push("/gardens/new");
  const isEmpty = gardens.items?.length === 0;

  const header = (
    <PageHeader
      title="Gardens"
      secondaryAction={{
        icon: "qr-code-outline",
        label: "Scan",
        accessibilityLabel: "Scan a bed's QR code",
        onPress: () => router.push("/scan"),
      }}
      action={
        gardens.items && !isEmpty
          ? { label: "New", accessibilityLabel: "Create garden", onPress: create }
          : undefined
      }
    />
  );

  if (gardens.error && !gardens.items) {
    return (
      <Screen header={header}>
        <LoadFailed message={gardens.error.message} onRetry={gardens.reload} />
      </Screen>
    );
  }

  if (!gardens.items) {
    return (
      <Screen header={header}>
        <LoadingNote label="Loading gardens…" />
      </Screen>
    );
  }

  return (
    <Screen header={header} refresh={[gardens]}>
      {/* A refresh that failed. The gardens below are from before it. */}
      {gardens.error ? (
        <LoadFailed message={gardens.error.message} onRetry={gardens.reload} />
      ) : null}
      {isEmpty ? (
        <Card>
          <Text accessibilityRole="header" style={styles.emptyTitle}>
            No gardens yet
          </Text>
          <Text style={styles.emptyText}>
            Create one to start tracking what you grow. You can add beds to it next.
          </Text>
          <Button label="Create garden" onPress={create} />
        </Card>
      ) : null}
      {groupByOwner(gardens.items).map((group) => (
        <View key={group.key}>
          <SectionHeader title={group.title} />
          <View style={styles.list}>
            {group.gardens.map((garden, index) => (
              <Pressable
                key={garden.id}
                testID={`garden-${garden.id}`}
                accessibilityRole="button"
                accessibilityLabel={`Open ${garden.name}`}
                onPress={() => router.push(`/gardens/${garden.id}`)}
                style={({ pressed }) => [
                  styles.row,
                  index > 0 && styles.divided,
                  pressed && styles.pressed,
                ]}
              >
                <GardenSquare garden={garden} />
                <View style={styles.text}>
                  <Text style={styles.name} numberOfLines={1}>
                    {garden.name}
                  </Text>
                  <Text style={styles.facts} numberOfLines={1}>
                    {factsOf(garden)}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={Palette.subtleIcon} />
              </Pressable>
            ))}
          </View>
        </View>
      ))}
      {gardens.moreError ? <ErrorNote message={gardens.moreError} /> : null}
      {gardens.hasMore ? (
        <Button
          label="Show more gardens"
          variant="secondary"
          loading={gardens.loadingMore}
          onPress={gardens.showMore}
        />
      ) : null}
    </Screen>
  );
}

// Personal gardens first, then each organization's, in the order they first appear (newest first).
function groupByOwner(items: GardenListItem[]) {
  const groups: { key: string; title: string; gardens: GardenListItem[] }[] = [];
  const personal = items.filter((garden) => !garden.organizationId);
  if (personal.length) groups.push({ key: "personal", title: "Your gardens", gardens: personal });
  for (const garden of items) {
    if (!garden.organizationId) continue;
    const group = groups.find((g) => g.key === garden.organizationId);
    if (group) group.gardens.push(garden);
    else
      groups.push({
        key: garden.organizationId,
        title: garden.organizationName ?? "Organization",
        gardens: [garden],
      });
  }
  return groups;
}

// "2 beds, 5 active plantings", or "No beds yet".
function factsOf(garden: GardenListItem) {
  if (garden.bedCount === 0) return "No beds yet";
  const beds = `${garden.bedCount} ${garden.bedCount === 1 ? "bed" : "beds"}`;
  const plantings = `${garden.currentPlantingCount} active ${
    garden.currentPlantingCount === 1 ? "planting" : "plantings"
  }`;
  return `${beds}, ${plantings}`;
}

const styles = StyleSheet.create({
  list: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.white,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 68,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Palette.supportingBorder },
  pressed: { backgroundColor: Palette.paleGreen },
  text: { flex: 1, gap: 3 },
  name: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  facts: { color: Palette.secondaryText, fontSize: 13 },
  emptyTitle: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  emptyText: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
});
