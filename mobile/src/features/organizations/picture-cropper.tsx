import { Directory, File, Paths } from "expo-file-system";
import { Image } from "expo-image";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
} from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ErrorNote } from "@/components/ui/error-note";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";

import type { OrganizationPicture, PictureFile } from "./api";
import { clampOffset, clampZoom, coverScale, cropRect, zoomAbout } from "./crop";

// The banner's shape, the same as on the organization's page.
export const BANNER_RATIO = 1.9;

// How wide each picture is stored: enough for a large phone at 3× without wasting space.
const STORED_WIDTH: Record<OrganizationPicture, number> = { banner: 1600, logo: 512 };
const JPEG_QUALITY = 0.85;
// How much of the picture outside the frame shows through the dimming.
const DIM = "rgba(0, 0, 0, 0.6)";

export type PickedImage = { uri: string; width: number; height: number };

type PictureCropperProps = {
  // The picture to crop, or undefined while the cropper is closed.
  image: PickedImage | undefined;
  picture: OrganizationPicture;
  onCancel: () => void;
  // Gets the cropped file, and uploads it. While it runs the buttons are busy; if it fails the
  // reason is shown and the cropper stays open.
  onDone: (file: PictureFile) => Promise<unknown>;
};

// A full-screen step after choosing a banner or logo, like a phone's own photo cropper: the whole
// picture on black, with a clear frame of the right shape (wide for the banner, square for the logo)
// and everything outside it dimmed. Drag to move the picture and pinch to zoom towards the fingers;
// the frame never shows past the picture's edges. Choose crops it to the frame, shrinks it, and
// hands it on as a JPEG.
export function PictureCropper({ image, picture, onCancel, onDone }: PictureCropperProps) {
  const insets = useSafeAreaInsets();
  const saving = useAction();
  // The area the picture is shown in, once it's been laid out.
  const [stage, setStage] = useState({ width: 0, height: 0 });

  const margin = picture === "banner" ? 16 : 40;
  const frameWidth = Math.max(
    1,
    Math.min(stage.width - margin * 2, picture === "banner" ? 560 : 360),
  );
  const frame = {
    width: frameWidth,
    height: picture === "banner" ? Math.round(frameWidth / BANNER_RATIO) : frameWidth,
  };
  const frameLeft = (stage.width - frame.width) / 2;
  const frameTop = (stage.height - frame.height) / 2;
  const size = image ? { width: image.width, height: image.height } : { width: 1, height: 1 };
  const base = coverScale(size, frame);

  const zoom = useSharedValue(1);
  const offsetX = useSharedValue(0);
  const offsetY = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const startZoom = useSharedValue(1);

  // Each new picture starts centred, just covering the frame.
  useEffect(() => {
    zoom.set(1);
    offsetX.set(0);
    offsetY.set(0);
  }, [image?.uri, zoom, offsetX, offsetY]);

  const pan = usePanGesture({
    onBegin: () => {
      "worklet";
      startX.set(offsetX.get());
      startY.set(offsetY.get());
    },
    onUpdate: (event) => {
      "worklet";
      const next = clampOffset(
        { x: startX.get() + event.translationX, y: startY.get() + event.translationY },
        size,
        frame,
        zoom.get(),
      );
      offsetX.set(next.x);
      offsetY.set(next.y);
    },
  });
  const pinch = usePinchGesture({
    onBegin: () => {
      "worklet";
      startZoom.set(zoom.get());
    },
    onUpdate: (event) => {
      "worklet";
      const from = zoom.get();
      const to = clampZoom(startZoom.get() * event.scale);
      // The fingers, measured from the frame's centre, stay over the same part of the picture.
      const focal = {
        x: event.focalX - (frameLeft + frame.width / 2),
        y: event.focalY - (frameTop + frame.height / 2),
      };
      const moved = zoomAbout({ x: offsetX.get(), y: offsetY.get() }, focal, from, to);
      const kept = clampOffset(moved, size, frame, to);
      zoom.set(to);
      offsetX.set(kept.x);
      offsetY.set(kept.y);
    },
  });
  const gestures = useSimultaneousGestures(pan, pinch);

  const placed = useAnimatedStyle(() => ({
    transform: [
      { translateX: offsetX.get() },
      { translateY: offsetY.get() },
      { scale: zoom.get() },
    ],
  }));

  async function choose() {
    if (!image) return;
    await saving.run(async () => {
      const rect = cropRect(size, frame, zoom.get(), { x: offsetX.get(), y: offsetY.get() });
      const file = await cropped(image.uri, rect, STORED_WIDTH[picture]);
      await onDone({ ...file, filename: `${picture}.jpg` });
    });
  }

  return (
    <Modal visible={image !== undefined} animationType="slide" onRequestClose={onCancel}>
      {/* A modal on Android is outside the app's root view, so it needs its own for gestures. */}
      <GestureHandlerRootView style={styles.page}>
        <Text accessibilityRole="header" style={[styles.title, { paddingTop: insets.top + 12 }]}>
          Move and scale
        </Text>

        <GestureDetector gesture={gestures}>
          <View
            style={styles.stage}
            onLayout={(event) => {
              const { width, height } = event.nativeEvent.layout;
              setStage({ width, height });
            }}
          >
            {stage.width > 0 && image ? (
              <>
                <Animated.View
                  style={[
                    {
                      position: "absolute",
                      width: size.width * base,
                      height: size.height * base,
                      left: frameLeft + (frame.width - size.width * base) / 2,
                      top: frameTop + (frame.height - size.height * base) / 2,
                    },
                    placed,
                  ]}
                >
                  <Image source={{ uri: image.uri }} style={StyleSheet.absoluteFill} />
                </Animated.View>

                {/* Everything outside the frame, dimmed: above, below, left, and right of it. */}
                <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                  <View style={[styles.dim, { top: 0, left: 0, right: 0, height: frameTop }]} />
                  <View
                    style={[
                      styles.dim,
                      { top: frameTop + frame.height, left: 0, right: 0, bottom: 0 },
                    ]}
                  />
                  <View
                    style={[
                      styles.dim,
                      { top: frameTop, left: 0, width: frameLeft, height: frame.height },
                    ]}
                  />
                  <View
                    style={[
                      styles.dim,
                      { top: frameTop, right: 0, width: frameLeft, height: frame.height },
                    ]}
                  />
                  <View
                    accessible
                    accessibilityLabel={
                      picture === "banner"
                        ? "The part used as the banner"
                        : "The part used as the logo"
                    }
                    style={[
                      styles.frame,
                      { left: frameLeft, top: frameTop, width: frame.width, height: frame.height },
                    ]}
                  />
                </View>
              </>
            ) : null}
          </View>
        </GestureDetector>

        {saving.error ? (
          <View style={styles.error}>
            <ErrorNote message={saving.error} />
          </View>
        ) : null}
        <View style={[styles.bar, { paddingBottom: insets.bottom + 12 }]}>
          <Pressable
            accessibilityRole="button"
            disabled={saving.busy}
            hitSlop={8}
            onPress={onCancel}
            style={({ pressed }) => [styles.barButton, pressed && styles.pressed]}
          >
            <Text style={styles.barLabel}>Cancel</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={picture === "banner" ? "Choose as banner" : "Choose as logo"}
            accessibilityState={{ busy: saving.busy }}
            disabled={saving.busy}
            hitSlop={8}
            onPress={() => void choose()}
            style={({ pressed }) => [styles.barButton, pressed && styles.pressed]}
          >
            {saving.busy ? (
              <ActivityIndicator color={Palette.white} />
            ) : (
              <Text style={[styles.barLabel, styles.choose]}>Choose</Text>
            )}
          </Pressable>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

// Cuts the rectangle out of the picture, shrinks it to `width` if it's wider, and saves it as a
// JPEG, so every banner and logo is small and the same type.
async function cropped(
  uri: string,
  rect: ReturnType<typeof cropRect>,
  width: number,
): Promise<Omit<PictureFile, "filename">> {
  try {
    const context = ImageManipulator.manipulate(uri).crop(rect);
    if (rect.width > width) context.resize({ width, height: null });
    const image = await context.renderAsync();
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY });
    const byteSize = new File(saved.uri).size;
    if (byteSize === 0) throw new Error("empty");
    return { uri: saved.uri, mediaType: "image/jpeg", byteSize };
  } catch {
    throw new Error("That picture couldn't be cropped. Try another one.");
  }
}

// How big a picked image is, when the system didn't say.
export async function measured(image: PickedImage): Promise<PickedImage> {
  if (image.width > 0 && image.height > 0) return image;
  try {
    const rendered = await ImageManipulator.manipulate(image.uri).renderAsync();
    return { uri: image.uri, width: rendered.width, height: rendered.height };
  } catch {
    throw new Error("That picture couldn't be read. Try another one.");
  }
}

// The organization's banner, saved on this device so a logo can be cropped from it.
export async function downloadedBanner(url: string): Promise<PickedImage> {
  try {
    const folder = new Directory(Paths.cache, "organization-pictures");
    folder.create({ idempotent: true, intermediates: true });
    const file = new File(folder, `banner-${Date.now()}.jpg`);
    const saved = await File.downloadFileAsync(url, file);
    return measured({ uri: saved.uri, width: 0, height: 0 });
  } catch {
    throw new Error("The banner couldn't be loaded. Check your connection.");
  }
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#000000" },
  title: {
    color: Palette.white,
    fontSize: 17,
    fontWeight: "600",
    textAlign: "center",
    paddingBottom: 12,
  },
  stage: { flex: 1, overflow: "hidden" },
  dim: { position: "absolute", backgroundColor: DIM },
  frame: {
    position: "absolute",
    borderWidth: 1.5,
    borderColor: Palette.white,
  },
  error: { paddingHorizontal: 16, paddingBottom: 8 },
  bar: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  barButton: { minWidth: 72, minHeight: 44, justifyContent: "center" },
  pressed: { opacity: 0.6 },
  barLabel: { color: Palette.white, fontSize: 17 },
  choose: { fontWeight: "600", textAlign: "right" },
});
