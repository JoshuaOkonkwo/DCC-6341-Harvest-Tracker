import { Ionicons } from "@react-native-vector-icons/ionicons";
import { Image } from "expo-image";
import { useEffect, useRef, useState } from "react";
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import Animated, { SlideInDown, SlideOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { ErrorNote } from "@/components/ui/error-note";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";

import type { PhotoDeleting, PhotoLabel, ViewablePhoto } from "./types";

type PhotoViewerProps<T extends ViewablePhoto> = {
  photos: T[];
  // The photo it opens on.
  startIndex: number;
  label: PhotoLabel;
  onClose: () => void;
  // Given, those allowed get a delete button for the photo shown.
  deleting?: PhotoDeleting<T>;
};

// One photo at a time, filling the screen, with its caption. Swipe sideways for the others. "3 of 7"
// says where you are. Those allowed can delete the photo shown, after a confirmation that slides up
// from the bottom. Mounted only while open.
export function PhotoViewer<T extends ViewablePhoto>({
  photos,
  startIndex,
  label,
  onClose,
  deleting,
}: PhotoViewerProps<T>) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(startIndex);
  const [confirming, setConfirming] = useState(false);
  const removing = useAction();
  const list = useRef<FlatList<T>>(null);

  // A deleted photo leaves the list. Stay at the same place, which now holds the next photo, or step
  // back from the end; close once there's nothing left.
  const shownIndex = Math.min(index, photos.length - 1);
  const photo = photos[shownIndex];
  useEffect(() => {
    if (photos.length === 0) onClose();
  }, [photos.length, onClose]);

  function settle(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const next = Math.round(event.nativeEvent.contentOffset.x / width);
    if (next !== index) {
      setIndex(next);
      setConfirming(false);
      removing.clearError();
    }
  }

  async function remove() {
    if (!photo || !deleting) return;
    if (await removing.run(() => deleting.onDelete(photo))) setConfirming(false);
  }

  if (!photo) return null;
  const name = photo.caption ?? label(shownIndex);
  const canDelete = deleting?.canDelete(photo) ?? false;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.screen}>
        <View style={[styles.bar, { paddingTop: insets.top + 8 }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            hitSlop={8}
            onPress={onClose}
            style={styles.barButton}
          >
            <Ionicons name="close" size={26} color={Palette.white} />
          </Pressable>
          <Text style={styles.counter}>{`${shownIndex + 1} of ${photos.length}`}</Text>
          {canDelete ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Delete ${name}`}
              hitSlop={8}
              onPress={() => {
                removing.clearError();
                setConfirming(true);
              }}
              style={styles.barButton}
            >
              <Ionicons name="trash-outline" size={24} color={Palette.white} />
            </Pressable>
          ) : (
            <View style={styles.barButton} />
          )}
        </View>

        <FlatList
          ref={list}
          data={photos}
          keyExtractor={(item) => item.id}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={Math.min(startIndex, photos.length - 1)}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          onMomentumScrollEnd={settle}
          renderItem={({ item, index: i }) => (
            <View style={[styles.page, { width }]}>
              {item.url ? (
                <Image
                  source={{ uri: item.url }}
                  style={styles.image}
                  contentFit="contain"
                  accessibilityLabel={item.caption ?? label(i)}
                />
              ) : (
                <Text style={styles.missing}>This photo isn&apos;t available right now.</Text>
              )}
            </View>
          )}
        />

        <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
          {photo.caption ? <Text style={styles.caption}>{photo.caption}</Text> : null}
        </View>

        {/* Floats over the bottom of the view, so the photo doesn't move when it opens. */}
        {confirming ? (
          <Animated.View
            accessibilityViewIsModal
            entering={SlideInDown.duration(220)}
            exiting={SlideOutDown.duration(180)}
            style={[styles.confirm, { paddingBottom: insets.bottom + 16 }]}
          >
            <ConfirmPanel
              question="Delete this photo? This can't be undone."
              confirmLabel="Yes, delete"
              confirmAccessibilityLabel={`Yes, delete ${name}`}
              cancelAccessibilityLabel={`Cancel deleting ${name}`}
              busy={removing.busy}
              onConfirm={remove}
              onCancel={() => setConfirming(false)}
            />
            {removing.error ? <ErrorNote message={removing.error} /> : null}
          </Animated.View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  // Near-black over the page, so the photo stands out and its colours aren't tinted.
  screen: { flex: 1, backgroundColor: Palette.photoBackdrop },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 8,
    paddingBottom: 8,
  },
  barButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  counter: { color: Palette.white, fontSize: 15, fontWeight: "600" },
  page: { flex: 1, alignItems: "center", justifyContent: "center" },
  image: { width: "100%", height: "100%" },
  missing: { color: Palette.white, fontSize: 14 },
  footer: { paddingHorizontal: 16, paddingTop: 12, gap: 12 },
  caption: { color: Palette.white, fontSize: 14, lineHeight: 21 },
  // The app's usual white sheet, floating over the bottom of the view so the photo stays put.
  confirm: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 16,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    backgroundColor: Palette.white,
  },
});
