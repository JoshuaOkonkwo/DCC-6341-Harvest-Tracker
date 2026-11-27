import { Image } from "expo-image";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";

import type { ViewablePhoto } from "./types";

type PhotoThumbProps = {
  photo: ViewablePhoto;
  size: number;
  // What a screen reader calls it when it has no caption.
  label: string;
  onPress: () => void;
};

// A square photo that opens it full size. A photo whose link Storage couldn't make says so.
export function PhotoThumb({ photo, size, label, onPress }: PhotoThumbProps) {
  const name = photo.caption ?? label;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${name}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        { width: size, height: size },
        pressed && styles.pressed,
      ]}
    >
      {photo.url ? (
        <Image source={{ uri: photo.url }} style={styles.image} contentFit="cover" />
      ) : (
        <View style={styles.missing}>
          <Text style={styles.missingText}>Not available</Text>
        </View>
      )}
    </Pressable>
  );
}

type MoreTileProps = {
  // The photo shown dimmed behind the count: the first one not shown.
  photo: ViewablePhoto | undefined;
  size: number;
  // "+4", or "+4+" when there may be more than were loaded.
  count: string;
  accessibilityLabel: string;
  onPress: () => void;
};

// The last tile of a row or grid when not every photo fits: the next photo, dimmed, with how many
// more there are.
export function MoreTile({ photo, size, count, accessibilityLabel, onPress }: MoreTileProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        { width: size, height: size },
        pressed && styles.pressed,
      ]}
    >
      {photo?.url ? (
        <Image source={{ uri: photo.url }} style={styles.image} contentFit="cover" />
      ) : null}
      <View style={styles.dim}>
        <Text style={styles.count}>{count}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: { borderRadius: 12, overflow: "hidden", backgroundColor: Palette.paleGreen },
  pressed: { opacity: 0.8 },
  image: { width: "100%", height: "100%" },
  missing: { flex: 1, alignItems: "center", justifyContent: "center", padding: 4 },
  missingText: { color: Palette.secondaryText, fontSize: 11, textAlign: "center" },
  // The forest green at 60% opacity, as behind dialogs, so the count reads on any photo.
  dim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Palette.scrim,
    alignItems: "center",
    justifyContent: "center",
  },
  count: { color: Palette.white, fontSize: 18, fontWeight: "700" },
});
