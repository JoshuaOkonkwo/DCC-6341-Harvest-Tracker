import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Sheet } from "@/components/ui/sheet";
import { useRefreshOnPull } from "@/components/ui/pull-to-refresh";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { ApiError } from "@/lib/api";

import { deletePlanting, listPlantings, movePlantings, type PlantingPosition } from "./api";
import { ArrangeGrid, type Cell } from "./arrange-grid";
import { plantingTitle } from "./format";
import { gridScrolls, PlantingGrid } from "./planting-grid";
import { PlantingList } from "./planting-list";
import type { Planting } from "./types";

// The most plantings the API sends in one page. The grid needs every one, so the rest follow.
const PER_PAGE = 100;
const VIEW_KEY = "bed.plantingsView";

type PlantingsView = "grid" | "list";

type BedPlantingsProps = {
  gardenBedId: string;
  rows: number;
  columns: number;
  capabilities: string[];
  // While the bed is being edited, plantings can be moved and deleted. Moves wait for Save changes.
  editing?: boolean;
  // Called when editing ends, with a message to show if something was saved.
  onEditingDone?: (message?: string) => void;
  // Opens the bed's details form. Offered while editing, until a planting has been moved, so moves
  // waiting for Save changes are never lost by leaving.
  onEditDetails?: () => void;
};

const OUT_OF_DATE =
  "This bed changed while you were arranging it. Check the plantings and try again.";

// Where each unfinished planting is, from what the server says.
function cellsOf(plantings: Planting[]) {
  return new Map<string, Cell>(
    plantings.map((p) => [p.id, { row: p.gridRow, column: p.gridColumn }]),
  );
}

// A bed's plantings, as its grid or as a list. The grid shows the unfinished ones in their cells,
// and an empty cell adds a planting there. The list shows every planting, finished ones too. The
// choice is remembered on this device.
export function BedPlantings({
  gardenBedId,
  rows,
  columns,
  capabilities,
  editing = false,
  onEditingDone,
  onEditDetails,
}: BedPlantingsProps) {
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
  useRefreshOnPull(plantings);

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
  const canMove = capabilities.includes("edit_planting");
  const unfinished = (plantings.items ?? []).filter((p) => p.status !== "completed");

  // Where each planting has been moved to while arranging. Nothing is sent until Save changes.
  // Until something moves, it is where the server says.
  const [moved, setMoved] = useState<{
    cells: Map<string, Cell>;
    expectedPositions: PlantingPosition[];
  }>();
  const [deletingPlanting, setDeletingPlanting] = useState<Planting>();
  const saving = useAction();
  const removing = useAction();
  const cells = moved?.cells ?? cellsOf(unfinished);
  // The plantings whose cell differs from the server's, as the API takes them.
  const moves = unfinished.flatMap((p) => {
    const cell = cells.get(p.id);
    return cell && (cell.row !== p.gridRow || cell.column !== p.gridColumn)
      ? [{ plantingId: p.id, gridRow: cell.row, gridColumn: cell.column }]
      : [];
  });

  function finishEditing(message?: string) {
    setMoved(undefined);
    onEditingDone?.(message);
  }

  // Puts a planting in a cell; whatever was there takes the planting's old cell.
  function place(plantingId: string, cell: Cell) {
    const from = cells.get(plantingId);
    if (!from) return;
    const next = new Map(cells);
    for (const [id, at] of next) {
      if (id !== plantingId && at.row === cell.row && at.column === cell.column) next.set(id, from);
    }
    next.set(plantingId, cell);
    setMoved({
      cells: next,
      // Keep the original snapshot even if the list refreshes while arranging.
      expectedPositions:
        moved?.expectedPositions ??
        unfinished.map((p) => ({
          plantingId: p.id,
          gridRow: p.gridRow,
          gridColumn: p.gridColumn,
        })),
    });
  }

  async function save() {
    if (!moved || moves.length === 0) {
      finishEditing();
      return;
    }
    const worked = await saving.run(async () => {
      try {
        await movePlantings(gardenBedId, moves, moved.expectedPositions);
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) {
          // Start again from what the server has now.
          setMoved(undefined);
          plantings.reload();
          throw new ApiError(409, OUT_OF_DATE);
        }
        throw error;
      }
    });
    if (worked) {
      plantings.reload();
      finishEditing(moves.length === 1 ? "Planting moved." : "Plantings moved.");
    }
  }

  async function confirmDelete() {
    const planting = deletingPlanting;
    if (!planting) return;
    if (await removing.run(() => deletePlanting(planting.id))) {
      setDeletingPlanting(undefined);
      setMoved((previous) => {
        if (!previous) return previous;
        const next = new Map(previous.cells);
        next.delete(planting.id);
        return {
          cells: next,
          // This deletion was ours, so it doesn't make our pending moves stale.
          expectedPositions: previous.expectedPositions.filter((p) => p.plantingId !== planting.id),
        };
      });
      plantings.reload();
    }
  }

  if (editing && canMove) {
    // Every planting must be here before any can move, or a cell that looks empty might not be.
    const ready = plantings.items !== undefined && !hasMore;
    return (
      <View style={styles.section}>
        {onEditDetails && moves.length === 0 ? (
          <Button label="Edit details" variant="secondary" onPress={onEditDetails} />
        ) : null}
        <Text accessibilityRole="header" style={styles.title}>
          Arrange plantings
        </Text>
        <Text style={styles.hint}>
          Drag a planting, or tap it and then tap where it should go. Dropping it on another
          planting swaps them. Moves are saved when you tap Save changes.
        </Text>
        {gridScrolls(width, columns) ? (
          <Text style={styles.hint}>{`Scroll sideways to see all ${columns} columns.`}</Text>
        ) : null}
        {plantings.error ? (
          <LoadFailed message={plantings.error.message} onRetry={plantings.reload} />
        ) : null}
        {moreError ? (
          <LoadFailed message={moreError} onRetry={showMore} />
        ) : !ready && !plantings.error ? (
          <LoadingNote label="Loading plantings…" />
        ) : null}
        {ready ? (
          <ArrangeGrid
            rows={rows}
            columns={columns}
            plantings={unfinished}
            cells={cells}
            onPlace={place}
            onDelete={(planting) => {
              removing.clearError();
              setDeletingPlanting(planting);
            }}
          />
        ) : null}
        {saving.error ? <ErrorNote message={saving.error} /> : null}
        <Button label="Save changes" loading={saving.busy} disabled={!ready} onPress={save} />
        <Button
          label="Cancel"
          variant="secondary"
          disabled={saving.busy}
          onPress={() => finishEditing()}
        />

        <Sheet
          visible={deletingPlanting !== undefined}
          onClose={() => setDeletingPlanting(undefined)}
        >
          {deletingPlanting ? (
            <ConfirmPanel
              question={`Delete ${plantingTitle(deletingPlanting)}? This also deletes its photos, and it can't be undone.`}
              confirmLabel="Yes, delete"
              confirmAccessibilityLabel={`Yes, delete ${plantingTitle(deletingPlanting)}`}
              cancelAccessibilityLabel={`Cancel deleting ${plantingTitle(deletingPlanting)}`}
              busy={removing.busy}
              onConfirm={confirmDelete}
              onCancel={() => setDeletingPlanting(undefined)}
            />
          ) : null}
          {removing.error ? <ErrorNote message={removing.error} /> : null}
        </Sheet>
      </View>
    );
  }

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
