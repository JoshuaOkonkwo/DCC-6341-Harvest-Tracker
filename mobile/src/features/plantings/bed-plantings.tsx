import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Palette } from "@/constants/palette";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";

import { listPlantings } from "./api";
import { gridScrolls, PlantingGrid } from "./planting-grid";
import { PlantingList } from "./planting-list";

// The most plantings the API sends in one page. The grid needs every one, so the rest follow.
const PER_PAGE = 100;
const VIEW_KEY = "bed.plantingsView";

type PlantingsView = "grid" | "list";

type BedPlantingsProps = {
  gardenBedId: string;
  rows: number;
  columns: number;
  capabilities: string[];
};

// A bed's plantings, as its grid or as a list. The grid shows the unfinished ones in their cells,
// and an empty cell adds a planting there. The list shows every planting, finished ones too. The
// choice is remembered on this device.
export function BedPlantings({ gardenBedId, rows, columns, capabilities }: BedPlantingsProps) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const [view, setView] = useState<PlantingsView>("grid");
  const loadPage = useCallback(
    (cursor?: string) => listPlantings(gardenBedId, { cursor, limit: PER_PAGE }),
    [gardenBedId],
  );
  const plantings = usePagedResource(loadPage);
  const { reload, hasMore, loadingMore, moreError, showMore } = plantings;
  useRefreshOnFocus(reload);

  useEffect(() => {
    AsyncStorage.getItem(VIEW_KEY)
      .then((stored) => {
        if (stored === "grid" || stored === "list") setView(stored);
      })
      .catch(() => {
        // Nothing to do: the grid is the default.
      });
  }, []);

  function choose(next: PlantingsView) {
    setView(next);
    AsyncStorage.setItem(VIEW_KEY, next).catch(() => {
      // Nothing to do: it's only a convenience.
    });
  }

  // The grid needs every planting, so the pages after the first load without being asked for. If
  // one fails the loading stops, and the person can try that page again.
  useEffect(() => {
    if (hasMore && !loadingMore && !moreError) void showMore();
  }, [hasMore, loadingMore, moreError, showMore]);

  const canAdd = capabilities.includes("create_planting");
  const unfinished = (plantings.items ?? []).filter((p) => p.status !== "completed");

  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <Text accessibilityRole="header" style={styles.title}>
          Plantings
        </Text>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel="Show plantings as"
          style={styles.views}
        >
          <Chip
            label="Grid"
            role="radio"
            selected={view === "grid"}
            onPress={() => choose("grid")}
          />
          <Chip
            label="List"
            role="radio"
            selected={view === "list"}
            onPress={() => choose("list")}
          />
        </View>
      </View>

      {plantings.error && !plantings.items ? (
        <LoadFailed message={plantings.error.message} onRetry={plantings.reload} />
      ) : null}
      {!plantings.items && !plantings.error ? <LoadingNote label="Loading plantings…" /> : null}

      {plantings.items ? (
        <>
          {/* A refresh that failed. What's shown is from before it. */}
          {plantings.error ? (
            <LoadFailed message={plantings.error.message} onRetry={plantings.reload} />
          ) : null}
          {view === "grid" ? (
            <>
              {gridScrolls(width, columns) ? (
                <Text style={styles.hint}>{`Scroll sideways to see all ${columns} columns.`}</Text>
              ) : null}
              <PlantingGrid
                rows={rows}
                columns={columns}
                plantings={unfinished}
                // While some plantings haven't arrived, a cell that looks empty might not be.
                canAdd={canAdd && !hasMore}
                onOpen={(planting) => router.push(`/plantings/${planting.id}`)}
                onAddAt={(row, column) =>
                  router.push(
                    `/garden-beds/${gardenBedId}/plantings/new?row=${row}&column=${column}`,
                  )
                }
              />
              {unfinished.length === 0 ? (
                <Text style={styles.empty}>
                  {canAdd ? "No plantings yet. Tap a + to add one." : "No plantings yet."}
                </Text>
              ) : null}
            </>
          ) : (
            <PlantingList plantings={plantings.items} />
          )}
          {loadingMore ? <LoadingNote label="Loading more plantings…" /> : null}
          {moreError ? <ErrorNote message={moreError} /> : null}
          {hasMore && moreError ? (
            <Button label="Show more plantings" variant="secondary" onPress={showMore} />
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  views: { flexDirection: "row", gap: 6 },
  hint: { color: Palette.secondaryText, fontSize: 12 },
  empty: { color: Palette.secondaryText, fontSize: 14, textAlign: "center", padding: 16 },
});
