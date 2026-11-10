import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Pill } from "@/components/ui/pill";
import { Screen } from "@/components/ui/screen";
import { SuccessNote } from "@/components/ui/success-note";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useResource } from "@/hooks/use-resource";

import { deleteGarden, getGarden, listGardenBeds, updateGarden } from "./api";
import { GardenGrid } from "./garden-grid";
import { gardenChangesFrom, ownerLabel } from "./garden-form";
import { NameDescriptionForm, type FormValues } from "./name-description-form";
import type { Garden } from "./types";

// The most beds the API sends in one page. The grid needs every bed, so the rest follow on their own.
const BEDS_PER_PAGE = 100;

type Mode = "viewing" | "editing" | "confirming-delete";

// One garden: its beds laid out on its grid, where an empty cell adds a bed. Whoever holds
// edit_garden can also edit or delete it, and whoever holds manage_permissions can change who can
// access it. Actions the person's capabilities don't include are left out. The API refuses them
// anyway.
export function GardenScreen({ gardenId }: { gardenId: string }) {
  const router = useRouter();
  const loadGarden = useCallback(() => getGarden(gardenId), [gardenId]);
  const loadBeds = useCallback(
    (cursor?: string) => listGardenBeds(gardenId, { cursor, limit: BEDS_PER_PAGE }),
    [gardenId],
  );
  const garden = useResource(loadGarden);
  const beds = usePagedResource(loadBeds);
  const deleting = useAction();
  const [mode, setMode] = useState<Mode>("viewing");
  // The garden as the server returned it after a save, which is newer than what was first loaded.
  const [saved, setSaved] = useState<Garden>();
  const [justSaved, setJustSaved] = useState(false);

  const { reload: reloadGarden } = garden;
  const { reload: reloadBeds, hasMore, loadingMore, moreError, showMore } = beds;
  const refresh = useCallback(() => {
    setSaved(undefined);
    reloadGarden();
    reloadBeds();
  }, [reloadGarden, reloadBeds]);
  useRefreshOnFocus(refresh);

  // The grid needs every bed, so the pages after the first are loaded without being asked for. If
  // one fails the loading stops, and the person can try that page again.
  useEffect(() => {
    if (hasMore && !loadingMore && !moreError) void showMore();
  }, [hasMore, loadingMore, moreError, showMore]);

  const current = saved ?? garden.data;

  if (garden.error && !current) {
    return (
      <Screen>
        <LoadFailed message={garden.error.message} onRetry={garden.reload} />
      </Screen>
    );
  }

  if (!current) {
    return (
      <Screen>
        <LoadingNote label="Loading garden…" />
      </Screen>
    );
  }

  const canAddBeds = current.capabilities.includes("create_bed");
  const canManage = current.capabilities.includes("edit_garden");
  const canManageAccess = current.capabilities.includes("manage_permissions");
  const { organizationId, gridRows, gridColumns } = current;

  // Only what changed is sent. If nothing did, the form just closes: there is nothing to save.
  async function save(values: FormValues) {
    const changes = gardenChangesFrom(current!, {
      name: values.name,
      description: values.description,
      gridRows: values.gridRows ?? current!.gridRows,
      gridColumns: values.gridColumns ?? current!.gridColumns,
      isPublic: values.isPublic ?? current!.isPublic,
    });
    if (Object.keys(changes).length === 0) {
      setMode("viewing");
      return;
    }
    setSaved(await updateGarden(gardenId, changes));
    setJustSaved(true);
    setMode("viewing");
  }

  // Goes back to where the garden was opened from, which refreshes itself. A garden opened without
  // one underneath (a link) opens the list of gardens instead.
  async function remove() {
    if (await deleting.run(() => deleteGarden(gardenId))) {
      if (router.canGoBack()) router.back();
      else router.replace("/gardens");
    }
  }

  return (
    <Screen>
      {justSaved ? <SuccessNote message="Changes saved." /> : null}

      {mode === "editing" ? (
        <Card>
          <NameDescriptionForm
            noun="garden"
            initialName={current.name}
            initialDescription={current.description ?? ""}
            gridSize={{ rows: gridRows, columns: gridColumns }}
            initialPublic={current.isPublic}
            submitLabel="Save changes"
            onSubmit={save}
            onCancel={() => setMode("viewing")}
          />
        </Card>
      ) : (
        <Card>
          <Text style={styles.title}>{current.name}</Text>
          {current.description ? (
            <Text style={styles.description}>{current.description}</Text>
          ) : null}
          <View style={styles.pills}>
            <Pill label={ownerLabel(current)} />
            <Pill label={`${gridRows} × ${gridColumns} grid`} />
            {current.isPublic ? <Pill label="Public" tone="quiet" /> : null}
          </View>
          {organizationId && canManageAccess ? (
            <Button
              label="Who can access this garden"
              variant="secondary"
              onPress={() =>
                router.push(`/gardens/${gardenId}/access?organizationId=${organizationId}`)
              }
            />
          ) : null}
          {mode === "viewing" && canManage ? (
            <View style={styles.actions}>
              <Button
                label="Edit garden"
                variant="secondary"
                onPress={() => {
                  setJustSaved(false);
                  setMode("editing");
                }}
              />
              <Button
                label="Delete garden"
                variant="destructive"
                onPress={() => {
                  deleting.clearError();
                  setMode("confirming-delete");
                }}
              />
            </View>
          ) : null}
        </Card>
      )}

      {mode === "confirming-delete" ? (
        <Card>
          <ConfirmPanel
            question={`Delete ${current.name}? This also deletes all its beds and everything recorded in them, and it can't be undone.`}
            confirmLabel="Yes, delete"
            confirmAccessibilityLabel={`Yes, delete ${current.name}`}
            cancelAccessibilityLabel={`Cancel deleting ${current.name}`}
            busy={deleting.busy}
            onConfirm={remove}
            onCancel={() => setMode("viewing")}
          />
          {deleting.error ? <ErrorNote message={deleting.error} /> : null}
        </Card>
      ) : null}

      <Text style={styles.heading}>Beds</Text>

      {beds.error && !beds.items ? (
        <LoadFailed message={beds.error.message} onRetry={beds.reload} />
      ) : null}
      {!beds.items && !beds.error ? <LoadingNote label="Loading beds…" /> : null}
      {beds.items ? (
        <>
          {/* A refresh that failed. The beds below are from before it. */}
          {beds.error ? <LoadFailed message={beds.error.message} onRetry={beds.reload} /> : null}
          <GardenGrid
            rows={gridRows}
            columns={gridColumns}
            beds={beds.items}
            // While some beds haven't arrived (still loading, or a page failed), a cell that looks
            // empty might not be, so none offers to add a bed.
            canAdd={canAddBeds && !hasMore}
            onOpenBed={(bed) => router.push(`/garden-beds/${bed.id}`)}
            onAddAt={(row, column) =>
              router.push(`/gardens/${gardenId}/garden-beds/new?row=${row}&column=${column}`)
            }
          />
          {beds.items.length === 0 ? (
            <Text style={styles.empty}>
              {canAddBeds ? "No beds yet. Tap a + to add one." : "No beds yet."}
            </Text>
          ) : null}
          {loadingMore ? <LoadingNote label="Loading more beds…" /> : null}
          {moreError ? <ErrorNote message={moreError} /> : null}
          {hasMore && moreError ? (
            <Button label="Show more beds" variant="secondary" onPress={showMore} />
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: Palette.forest, fontSize: 22, fontWeight: "500" },
  heading: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  description: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
  pills: { flexDirection: "row", gap: 6 },
  actions: { gap: 8 },
  empty: { color: Palette.secondaryText, fontSize: 14, textAlign: "center", padding: 16 },
});
