import { useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";

import { PhotoGridModal } from "./photo-grid-modal";
import { MoreTile, PhotoThumb } from "./photo-thumb";
import { PhotoViewer } from "./photo-viewer";
import type { PhotoDeleting, PhotoLabel, ViewablePhoto } from "./types";

const SIZE = 72;
const GAP = 8;
// How many fit before the row has been measured: a phone's card is about this wide.
const FIT_BEFORE_LAYOUT = 4;

type PhotoRowProps<T extends ViewablePhoto> = {
  // What the page of all its photos is called, such as "Observation photos".
  title: string;
  photos: T[];
  label: PhotoLabel;
  deleting?: PhotoDeleting<T>;
};

// A record's photos on its card, on one line. When they don't all fit, the last place shows the
// next photo dimmed with how many more there are ("+3"), counting the one it covers, so it never
// says "+1". A photo opens them full size, starting there; "+N" opens a page of them all, three
// across, as on the planting's Photos page.
export function PhotoRow<T extends ViewablePhoto>({
  title,
  photos,
  label,
  deleting,
}: PhotoRowProps<T>) {
  const [fit, setFit] = useState(FIT_BEFORE_LAYOUT);
  const [open, setOpen] = useState<number>();
  const [showingAll, setShowingAll] = useState(false);

  function measure(event: LayoutChangeEvent) {
    const width = event.nativeEvent.layout.width;
    setFit(Math.max(1, Math.floor((width + GAP) / (SIZE + GAP))));
  }

  if (photos.length === 0) return null;
  const overflow = photos.length > fit;
  const shown = overflow ? fit - 1 : photos.length;
  const hidden = photos.length - shown;

  return (
    <View style={styles.row} onLayout={measure}>
      {photos.slice(0, shown).map((photo, index) => (
        <PhotoThumb
          key={photo.id}
          photo={photo}
          size={SIZE}
          label={label(index)}
          onPress={() => setOpen(index)}
        />
      ))}
      {overflow ? (
        <MoreTile
          photo={photos[shown]}
          size={SIZE}
          count={`+${hidden}`}
          accessibilityLabel={`Show all ${photos.length} photos`}
          onPress={() => setShowingAll(true)}
        />
      ) : null}
      {showingAll ? (
        <PhotoGridModal
          title={title}
          photos={photos}
          label={label}
          deleting={deleting}
          onClose={() => setShowingAll(false)}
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
  row: { flexDirection: "row", gap: GAP },
});
