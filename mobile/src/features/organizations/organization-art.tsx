import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";

import { colorOf } from "@/constants/card-colors";
import { Palette } from "@/constants/palette";
import { initialsOf } from "@/lib/initials";

import { shownColor } from "./organization-form";

// An organization's pictures: the banner and logo a manager uploaded. Without them, a pattern is
// drawn: its accent colour (the one a manager picked, or one worked out from its id) with soft
// lighter circles over it, the feature surface from ui-spec.md, section 4. The pattern also sits
// behind an uploaded picture while it loads.

type Pictured = {
  id: string;
  color: string | null;
  bannerUrl?: string | null;
  logoUrl?: string | null;
};

// The wide area at the top of the organization's page, about 1.9 : 1.
export function OrganizationBanner({ organization }: { organization: Pictured }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="organization-banner"
      style={[styles.banner, { backgroundColor: colorOf(shownColor(organization)) }]}
    >
      <View style={[styles.circle, styles.bannerCircleLarge]} />
      <View style={[styles.circle, styles.bannerCircleSmall]} />
      {organization.bannerUrl ? (
        <Image
          testID="organization-banner-image"
          source={{ uri: organization.bannerUrl }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={150}
        />
      ) : null}
    </View>
  );
}

// The rounded square that stands for the organization in lists and on its page: its logo, or else
// the middle of its banner, or else its initials in white on the pattern. Decorative: the name is
// always written next to it.
export function OrganizationThumbnail({
  organization,
  size,
}: {
  organization: Pictured & { name: string };
  size: number;
}) {
  const picture = organization.logoUrl ?? organization.bannerUrl ?? null;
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
      {picture ? (
        <Image
          testID={`organization-square-image-${organization.id}`}
          source={{ uri: picture }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={150}
        />
      ) : (
        <>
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
        </>
      )}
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
