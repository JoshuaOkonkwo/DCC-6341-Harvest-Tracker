import { useCallback } from "react";
import { StyleSheet, Text } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { Palette } from "@/constants/palette";
import { useAuth } from "@/contexts/AuthContext";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useResource } from "@/hooks/use-resource";
import { isNotFound, NotFoundScreen } from "@/features/gardens/access-notes";
import { PhotoGrid } from "@/features/photos/photo-grid";

import { deletePlantingPhoto, getPlanting, listPlantingPhotos } from "./api";
import { plantingTitle } from "./format";
import type { PlantingPhoto } from "./types";

// Every photo of a planting, three across, opened from "+N" on the planting's photo preview. A
// photo opens them full size, where those allowed (edit_planting, or having added it) can delete
// one. Their links expire, so the page reloads whenever it comes back into focus.
export function PlantingPhotosScreen({ plantingId }: { plantingId: string }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const loadPlanting = useCallback(() => getPlanting(plantingId), [plantingId]);
  const planting = useResource(loadPlanting);
  const loadPage = useCallback(
    (cursor?: string) => listPlantingPhotos(plantingId, { cursor }),
    [plantingId],
  );
  const photos = usePagedResource(loadPage);
  useRefreshOnFocus(photos.reload);

  if (isNotFound(planting.error)) return <NotFoundScreen message={planting.error.message} />;
  if (planting.error && !planting.data) {
    return (
      <Screen>
        <LoadFailed message={planting.error.message} onRetry={planting.reload} />
      </Screen>
    );
  }
  if (!planting.data || (!photos.items && !photos.error)) {
    return (
      <Screen>
        <LoadingNote label="Loading photos…" />
      </Screen>
    );
  }

  const canEdit = planting.data.capabilities.includes("edit_planting");
  const canDelete = (photo: PlantingPhoto) =>
    canEdit || (userId !== undefined && photo.uploadedByUserId === userId);

  return (
    <Screen refresh={[photos]}>
      <Text accessibilityRole="header" style={styles.title}>
        {plantingTitle(planting.data)}
      </Text>
      {photos.error ? <LoadFailed message={photos.error.message} onRetry={photos.reload} /> : null}
      {photos.items?.length === 0 ? <Text style={styles.empty}>No photos yet.</Text> : null}
      <PhotoGrid
        photos={photos.items ?? []}
        label={(index) => `Photo ${index + 1}`}
        deleting={{
          canDelete,
          onDelete: async (photo) => {
            await deletePlantingPhoto(photo.id);
            photos.reload();
          },
        }}
      />
      {photos.moreError ? <ErrorNote message={photos.moreError} /> : null}
      {photos.hasMore ? (
        <Button
          label="Show more photos"
          variant="secondary"
          loading={photos.loadingMore}
          onPress={photos.showMore}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: Palette.forest, fontSize: 18, fontWeight: "500" },
  empty: { color: Palette.secondaryText, fontSize: 14, textAlign: "center", padding: 16 },
});
