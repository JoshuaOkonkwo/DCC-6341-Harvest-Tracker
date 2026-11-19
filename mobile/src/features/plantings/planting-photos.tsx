import { Image } from "expo-image";
import { useCallback, useState } from "react";
import { StyleSheet, Text } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { useRefreshOnPull } from "@/components/ui/pull-to-refresh";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";

import { deletePlantingPhoto, listPlantingPhotos } from "./api";
import type { PlantingPhoto } from "./types";

type PlantingPhotosProps = {
  plantingId: string;
  // Whether the person may delete this photo: anyone with edit_planting, or whoever added it. The API
  // refuses everyone else anyway. Without it, every photo can be deleted.
  canDelete?: (photo: PlantingPhoto) => boolean;
};

// A planting's photos, each removable after a confirmation by those allowed to. Their links expire,
// so the list reloads whenever the screen comes back into focus.
export function PlantingPhotos({ plantingId, canDelete = () => true }: PlantingPhotosProps) {
  const loadPage = useCallback(
    (cursor?: string) => listPlantingPhotos(plantingId, { cursor }),
    [plantingId],
  );
  const photos = usePagedResource(loadPage);
  const removing = useAction();
  const [confirming, setConfirming] = useState<string>();
  useRefreshOnFocus(photos.reload);
  useRefreshOnPull(photos);

  async function remove(photoId: string) {
    if (await removing.run(() => deletePlantingPhoto(photoId))) {
      setConfirming(undefined);
      photos.reload();
    }
  }

  if (photos.error && !photos.items) {
    return <LoadFailed message={photos.error.message} onRetry={photos.reload} />;
  }
  if (!photos.items) return <LoadingNote label="Loading photos…" />;

  return (
    <>
      {photos.error ? <LoadFailed message={photos.error.message} onRetry={photos.reload} /> : null}
      {photos.items.length === 0 ? <Text style={styles.empty}>No photos yet.</Text> : null}
      {photos.items.map((photo, index) => (
        <Card key={photo.id}>
          {photo.url ? (
            <Image
              source={{ uri: photo.url }}
              style={styles.image}
              contentFit="cover"
              accessibilityLabel={photo.caption ?? `Photo ${index + 1}`}
            />
          ) : (
            <Text style={styles.empty}>This photo isn&apos;t available right now.</Text>
          )}
          {photo.caption ? <Text style={styles.caption}>{photo.caption}</Text> : null}
          {!canDelete(photo) ? null : confirming === photo.id ? (
            <>
              <ConfirmPanel
                question="Delete this photo? This can't be undone."
                confirmLabel="Yes, delete"
                confirmAccessibilityLabel={`Yes, delete photo ${index + 1}`}
                cancelAccessibilityLabel={`Cancel deleting photo ${index + 1}`}
                busy={removing.busy}
                onConfirm={() => remove(photo.id)}
                onCancel={() => setConfirming(undefined)}
              />
              {removing.error ? <ErrorNote message={removing.error} /> : null}
            </>
          ) : (
            <Button
              label="Delete photo"
              accessibilityLabel={`Delete photo ${index + 1}`}
              variant="destructive"
              onPress={() => {
                removing.clearError();
                setConfirming(photo.id);
              }}
            />
          )}
        </Card>
      ))}
      {photos.moreError ? <ErrorNote message={photos.moreError} /> : null}
      {photos.hasMore ? (
        <Button
          label="Show more photos"
          variant="secondary"
          loading={photos.loadingMore}
          onPress={photos.showMore}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  image: { width: "100%", aspectRatio: 4 / 3, borderRadius: 14 },
  caption: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
  empty: { color: Palette.secondaryText, fontSize: 14, textAlign: "center", padding: 16 },
});
