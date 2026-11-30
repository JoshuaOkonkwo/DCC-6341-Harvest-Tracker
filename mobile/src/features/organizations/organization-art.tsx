import { StyleSheet, Text, View } from "react-native";

import { colorOf } from "@/constants/card-colors";
import { Palette } from "@/constants/palette";
import { initialsOf } from "@/lib/initials";

import { shownColor } from "./organization-form";

// An organization's pictures. Until a banner or logo is uploaded, both are drawn: its accent colour
// (the one a manager picked, or one worked out from its id) with soft lighter circles over it, the
// feature surface from ui-spec.md, section 4.

type Colored = { id: string; color: string | null };

// The wide area at the top of the organization's page, about 1.9 : 1.
export function OrganizationBanner({ organization }: { organization: Colored }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="organization-banner"
      style={[styles.banner, { backgroundColor: colorOf(shownColor(organization)) }]}
    >
      <View style={[styles.circle, styles.bannerCircleLarge]} />
      <View style={[styles.circle, styles.bannerCircleSmall]} />
    </View>
  );
}

// The rounded square that stands for the organization in lists and on its page: its initials in
// white over the same surface as the banner. Decorative: the name is always written next to it.
export function OrganizationThumbnail({
  organization,
  size,
}: {
  organization: Colored & { name: string };
  size: number;
}) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={`organization-square-${organization.id}`}
      style={[
        styles.thumbnail,
        {
          width: size,
          height: size,
          borderRadius: size * 0.25,
          backgroundColor: colorOf(shownColor(organization)),
        },
      ]}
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
        {initialsOf(organization.name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { width: "100%", aspectRatio: 1.9, maxHeight: 240, overflow: "hidden" },
  // White at low opacity, so the circles read as a lighter shade of whatever the colour is.
  circle: { position: "absolute", backgroundColor: Palette.white, opacity: 0.14 },
  bannerCircleLarge: { width: 260, height: 260, borderRadius: 130, right: -70, top: -120 },
  bannerCircleSmall: {
    width: 140,
    height: 140,
    borderRadius: 70,
    left: -40,
    bottom: -70,
    opacity: 0.09,
  },
  thumbnail: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  initials: { color: Palette.white, fontWeight: "700" },
});
