import { Ionicons } from "@react-native-vector-icons/ionicons";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Palette } from "@/constants/palette";

// How tall the bar is below the status bar.
export const TOP_BAR_HEIGHT = 52;

type IconName = ComponentProps<typeof Ionicons>["name"];

export type TopBarProps = {
  title: string;
  // What the page is, for the gear's and the ⓘ's labels: "organization" or "class".
  noun?: string;
  // 0 over the banner (transparent, light icons on dark circles), 1 once the banner has scrolled
  // away (a solid bar with the name). Anything between fades from one to the other.
  progress: SharedValue<number>;
  onBack: () => void;
  // The gear, for people who manage the organization: opens its options menu.
  onOptions?: () => void;
  // The ⓘ, for everyone else: opens About this organization. Both are left out while the
  // organization loads.
  onAbout?: () => void;
  // Given to people who can invite, for a shortcut to the invites page.
  onInvite?: () => void;
  inviteLabel?: string;
};

// The organization page's own header, drawn over its banner. It starts see-through so the banner
// shows, then turns into an ordinary bar with the organization's name as the page scrolls, the way
// Facebook group pages do. A long name is cut to one line with "…" to fit.
export function OrganizationTopBar({
  title,
  noun = "organization",
  progress,
  onBack,
  onOptions,
  onAbout,
  onInvite,
  inviteLabel = "Invite people",
}: TopBarProps) {
  const insets = useSafeAreaInsets();
  const solid = useAnimatedStyle(() => ({ opacity: progress.value }));

  return (
    <View style={[styles.bar, { paddingTop: insets.top, height: insets.top + TOP_BAR_HEIGHT }]}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.background, solid]} />
      <BarButton icon="chevron-back" label="Back" progress={progress} onPress={onBack} />
      {/* The page already says the name in its own heading, so a screen reader skips this copy. */}
      <Animated.Text
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        numberOfLines={1}
        style={[styles.title, solid]}
      >
        {title}
      </Animated.Text>
      {onInvite ? (
        <BarButton
          icon="person-add-outline"
          label={inviteLabel}
          progress={progress}
          onPress={onInvite}
        />
      ) : null}
      {onOptions ? (
        <BarButton
          icon="settings-outline"
          label={`${noun[0]!.toUpperCase()}${noun.slice(1)} options`}
          progress={progress}
          onPress={onOptions}
        />
      ) : onAbout ? (
        <BarButton
          icon="information-circle-outline"
          label={`About this ${noun}`}
          progress={progress}
          onPress={onAbout}
        />
      ) : (
        <View style={styles.button} />
      )}
    </View>
  );
}

// A round icon button that reads over a photo or the dark banner (white on a translucent dark
// circle) and over the solid bar (green, no circle), crossfading between the two.
function BarButton({
  icon,
  label,
  progress,
  onPress,
}: {
  icon: IconName;
  label: string;
  progress: SharedValue<number>;
  onPress: () => void;
}) {
  const overBanner = useAnimatedStyle(() => ({ opacity: 1 - progress.value }));
  const overBar = useAnimatedStyle(() => ({ opacity: progress.value }));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={onPress}
      style={styles.button}
    >
      <Animated.View style={[StyleSheet.absoluteFill, styles.circle, overBanner]} />
      <Animated.View style={[styles.icon, overBanner]}>
        <Ionicons name={icon} size={22} color={Palette.white} />
      </Animated.View>
      <Animated.View style={[styles.icon, overBar]}>
        <Ionicons name={icon} size={22} color={Palette.actionGreen} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 8,
  },
  background: {
    backgroundColor: Palette.pageBackground,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.border,
  },
  title: { flex: 1, color: Palette.forest, fontSize: 17, fontWeight: "600", textAlign: "center" },
  button: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  circle: { borderRadius: 20, backgroundColor: Palette.scrim },
  icon: { position: "absolute" },
});
