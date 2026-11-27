import { useRouter } from "expo-router";
import { useCallback } from "react";
import { StyleSheet, Text } from "react-native";

import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { useRefreshOnPull } from "@/components/ui/pull-to-refresh";
import { Palette } from "@/constants/palette";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { PhotoGrid } from "@/features/photos/photo-grid";

import { AddPhoto } from "./add-photo";
import { deletePlantingPhoto, listPlantingPhotos } from "./api";
import type { PlantingPhoto } from "./types";

// Three rows of three. Past that, the last tile is "+N" and opens the planting's photos page.
const PREVIEW_TILES = 9;
// The most photos a planting can have of its own (MAX_PLANTING_PHOTOS in the backend's
// photoService.ts). The API checks again.
export const MAX_PLANTING_PHOTOS = 50;
// More than a planting can hold, so the preview has every photo: "+N" is exact, and the count
// below can tell when the planting is full.
const PREVIEW_PAGE = 100;

type PlantingPhotosProps = {
  plantingId: string;
  // Whether the person may delete this photo: anyone with edit_planting, or whoever added it. The API
  // refuses everyone else anyway. Without it, every photo can be deleted.
  canDelete?: (photo: PlantingPhoto) => boolean;
  // Whether the person may add photos (upload_photo). Given, the add prompt sits above the grid
  // until the planting is full.
  canAdd?: boolean;
};

// A planting's photos as a preview grid. A photo opens them full size, where those allowed can
// delete one after a confirmation; "+N" opens the page of every photo. Their links expire, so the
// grid reloads whenever the screen comes back into focus.
export function PlantingPhotos({
  plantingId,
  canDelete = () => true,
  canAdd = false,
}: PlantingPhotosProps) {
  const router = useRouter();
  const loadPage = useCallback(
    (cursor?: string) => listPlantingPhotos(plantingId, { cursor, limit: PREVIEW_PAGE }),
    [plantingId],
  );
  const photos = usePagedResource(loadPage);
  useRefreshOnFocus(photos.reload);
  useRefreshOnPull(photos);

  if (photos.error && !photos.items) {
    return <LoadFailed message={photos.error.message} onRetry={photos.reload} />;
  }
  if (!photos.items) return <LoadingNote label="Loading photos…" />;

  const full = photos.items.length >= MAX_PLANTING_PHOTOS;

  return (
    <>
      {canAdd && !full ? <AddPhoto plantingId={plantingId} onAdded={photos.reload} /> : null}
      {canAdd && full ? (
        <Text style={styles.full}>
          {`This planting has ${MAX_PLANTING_PHOTOS} photos, the most it can have. Delete one to add another.`}
        </Text>
      ) : null}
      {photos.error ? <LoadFailed message={photos.error.message} onRetry={photos.reload} /> : null}
      {photos.items.length === 0 ? <Text style={styles.empty}>No photos yet.</Text> : null}
      <PhotoGrid
        photos={photos.items}
        label={(index) => `Photo ${index + 1}`}
        maxTiles={PREVIEW_TILES}
        hasMore={photos.hasMore}
        onMore={() => router.push(`/plantings/${plantingId}/photos`)}
        deleting={{
          canDelete,
          onDelete: async (photo) => {
            await deletePlantingPhoto(photo.id);
            photos.reload();
          },
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  empty: { color: Palette.secondaryText, fontSize: 14, textAlign: "center", padding: 16 },
  full: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
});
