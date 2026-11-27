import { useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";

import { MoreTile, PhotoThumb } from "./photo-thumb";
import { PhotoViewer } from "./photo-viewer";
import type { PhotoDeleting, PhotoLabel, ViewablePhoto } from "./types";

const COLUMNS = 3;
const GAP = 6;
// The tile size before the grid has been measured: a third of a phone's content width.
const SIZE_BEFORE_LAYOUT = 104;

type PhotoGridProps<T extends ViewablePhoto> = {
  photos: T[];
  label: PhotoLabel;
  deleting?: PhotoDeleting<T>;
  // Shows at most this many tiles, the last of them "+N" when there are more. Without it, every
  // photo is shown.
  maxTiles?: number;
  // Whether there may be more photos than `photos` holds, so "+N" says "+N+".
  hasMore?: boolean;
  // What "+N" opens, such as a page of every photo. Without it, the photos open full size there.
  onMore?: () => void;
};

// Photos as a grid three across, for where they're the subject, such as a planting's Photos. Any
// photo opens them full size, starting there.
export function PhotoGrid<T extends ViewablePhoto>({
  photos,
  label,
  deleting,
  maxTiles,
  hasMore = false,
  onMore,
}: PhotoGridProps<T>) {
  const [size, setSize] = useState(SIZE_BEFORE_LAYOUT);
  const [open, setOpen] = useState<number>();

  function measure(event: LayoutChangeEvent) {
    const width = event.nativeEvent.layout.width;
    setSize(Math.floor((width - GAP * (COLUMNS - 1)) / COLUMNS));
  }

  if (photos.length === 0) return null;
  const overflow = maxTiles !== undefined && (photos.length > maxTiles || hasMore);
  const shown = overflow ? maxTiles - 1 : photos.length;
  const hidden = photos.length - shown;

  return (
    <View style={styles.grid} onLayout={measure}>
      {photos.slice(0, shown).map((photo, index) => (
        <PhotoThumb
          key={photo.id}
          photo={photo}
          size={size}
          label={label(index)}
          onPress={() => setOpen(index)}
        />
      ))}
      {overflow ? (
        <MoreTile
          photo={photos[shown]}
          size={size}
          count={`+${hidden}${hasMore ? "+" : ""}`}
          accessibilityLabel={hasMore ? "Show all photos" : `Show all ${photos.length} photos`}
          onPress={onMore ?? (() => setOpen(shown))}
        />
      ) : null}
      {open !== undefined ? (
        <PhotoViewer
          photos={photos}
          startIndex={open}
          label={label}
          deleting={deleting}
          onClose={() => setOpen(undefined)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GAP },
});
