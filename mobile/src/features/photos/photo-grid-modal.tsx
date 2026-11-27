import { useEffect } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Palette } from "@/constants/palette";

import { PhotoGrid } from "./photo-grid";
import type { PhotoDeleting, PhotoLabel, ViewablePhoto } from "./types";

type PhotoGridModalProps<T extends ViewablePhoto> = {
  title: string;
  photos: T[];
  label: PhotoLabel;
  deleting?: PhotoDeleting<T>;
  onClose: () => void;
};

// A record's photos as a full-screen page, three across: what "+N" on a card opens, like the
// planting's Photos page. A photo opens them full size. Mounted only while open; closes itself
// once the last photo is deleted.
export function PhotoGridModal<T extends ViewablePhoto>({
  title,
  photos,
  label,
  deleting,
  onClose,
}: PhotoGridModalProps<T>) {
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (photos.length === 0) onClose();
  }, [photos.length, onClose]);

  return (
    <Modal visible animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <View style={styles.bar}>
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close photos"
            hitSlop={8}
            onPress={onClose}
            style={styles.close}
          >
            <Text style={styles.closeText}>Close</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 16 }]}>
          <PhotoGrid photos={photos} label={label} deleting={deleting} />
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Palette.pageBackground },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  title: { color: Palette.forest, fontSize: 18, fontWeight: "600" },
  close: { minHeight: 44, justifyContent: "center" },
  closeText: { color: Palette.actionGreen, fontSize: 16, fontWeight: "600" },
  content: { padding: 16 },
});
