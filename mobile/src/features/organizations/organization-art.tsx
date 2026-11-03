import { StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";
import { initialsOf } from "@/lib/initials";

// An organization's pictures. There is no upload yet, so both are drawn: the deep-green feature
// surface from ui-spec.md, section 4, with its ambient circles. When banners can be uploaded, the
// banner shows the image and the thumbnail shows a centered square of the same image, the way
// Facebook groups use one cover photo for both.

// The wide picture at the top of the organization's page, about 1.9 : 1.
export function OrganizationBanner() {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.banner}
    >
      <View style={[styles.circle, styles.bannerCircleLarge]} />
      <View style={[styles.circle, styles.bannerCircleSmall]} />
    </View>
  );
}

// The rounded square that stands for the organization in lists and on its page: its initials over
// the same surface as the banner. Decorative: the name is always written next to it.
export function OrganizationThumbnail({ name, size }: { name: string; size: number }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.thumbnail, { width: size, height: size, borderRadius: size * 0.25 }]}
    >
      <View
        style={[
          styles.circle,
          {
            width: size * 0.9,
            height: size * 0.9,
            borderRadius: size * 0.45,
            right: -size * 0.35,
            top: -size * 0.35,
          },
        ]}
      />
      <Text style={[styles.initials, { fontSize: size * 0.36 }]} numberOfLines={1}>
        {initialsOf(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    width: "100%",
    aspectRatio: 1.9,
    maxHeight: 240,
    backgroundColor: Palette.deepGreen,
    overflow: "hidden",
  },
  circle: { position: "absolute", backgroundColor: Palette.supportingGreen, opacity: 0.35 },
  bannerCircleLarge: { width: 260, height: 260, borderRadius: 130, right: -70, top: -120 },
  bannerCircleSmall: {
    width: 140,
    height: 140,
    borderRadius: 70,
    left: -40,
    bottom: -70,
    backgroundColor: Palette.leafGreen,
    opacity: 0.2,
  },
  thumbnail: {
    backgroundColor: Palette.deepGreen,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  initials: { color: Palette.white, fontWeight: "700" },
});
