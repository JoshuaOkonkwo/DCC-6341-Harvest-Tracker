import { useCallback } from "react";
import { StyleSheet, Text } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { Palette } from "@/constants/palette";
import { PhotoGrid } from "@/features/photos/photo-grid";
import type { ViewablePhoto } from "@/features/photos/types";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";

import { listBoardPhotos } from "./api";

// Every photo posted on the board, newest post first, three across, like a planting's Photos page.
// Any photo opens them full size.
export function BoardPhotosScreen({ organizationId }: { organizationId: string }) {
  const loadPage = useCallback(
    (cursor?: string) => listBoardPhotos(organizationId, { cursor }),
    [organizationId],
  );
  const photos = usePagedResource(loadPage);
  useRefreshOnFocus(photos.reload);

  const viewable: ViewablePhoto[] = (photos.items ?? []).map((photo) => ({
    id: photo.storedFileId,
    url: photo.url,
    caption: null,
    uploadedByUserId: "",
  }));

  return (
    <Screen refresh={[photos]}>
      {photos.error && !photos.items ? (
        <LoadFailed message={photos.error.message} onRetry={photos.reload} />
      ) : !photos.items ? (
        <LoadingNote label="Loading photos…" />
      ) : (
        <>
          {viewable.length === 0 ? (
            <Text style={styles.empty}>No photos on the board yet.</Text>
          ) : (
            <PhotoGrid photos={viewable} label={(index) => `Board photo ${index + 1}`} />
          )}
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
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  empty: { color: Palette.secondaryText, fontSize: 14 },
});
