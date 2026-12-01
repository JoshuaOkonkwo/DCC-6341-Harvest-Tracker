import { StatusBar } from "expo-status-bar";
import { useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedReaction,
  useAnimatedRef,
  useDerivedValue,
  useScrollOffset,
  useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import { PullProvider, usePullToRefresh, type Refreshable } from "@/components/ui/pull-to-refresh";
import { Palette } from "@/constants/palette";

import { OrganizationTopBar, TOP_BAR_HEIGHT, type TopBarProps } from "./organization-top-bar";

// Same as Screen's, so the page lines up with the rest of the app on wide screens.
const MAX_CONTENT_WIDTH = 800;

type BannerPageProps = {
  // The wide picture at the top. Until the page has loaded there is none, and the bar is solid.
  banner?: ReactNode;
  // What pulling the page down refreshes. Sections inside join in with useRefreshOnPull.
  refresh: Refreshable[];
  bar: Omit<TopBarProps, "progress">;
  children: ReactNode;
};

// A page laid out like a Facebook group (an organization's, or a class's): a banner, then the
// page under it, with a top bar that's see-through over the banner and turns solid, with the
// name, once the banner has scrolled under it.
export function BannerPage({ banner, refresh, bar, children }: BannerPageProps) {
  const insets = useSafeAreaInsets();
  const barBottom = insets.top + TOP_BAR_HEIGHT;
  // The page draws its own scroll view, under its own top bar, so it sets up pulling down itself.
  const { refreshControl, context } = usePullToRefresh(refresh, barBottom);

  // How far the page has scrolled decides how solid the top bar is.
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const offset = useScrollOffset(scrollRef);
  const [bannerHeight, setBannerHeight] = useState(0);
  const progress = useDerivedValue(() =>
    bannerHeight === 0
      ? 0
      : interpolate(
          offset.value,
          [bannerHeight - barBottom - 32, bannerHeight - barBottom],
          [0, 1],
          Extrapolation.CLAMP,
        ),
  );
  // Light status bar text over the dark banner, dark once the bar is solid.
  const [overBanner, setOverBanner] = useState(true);
  useAnimatedReaction(
    () => progress.value < 0.5,
    (now, before) => {
      if (now !== before) scheduleOnRN(setOverBanner, now);
    },
  );
  const solid = useSharedValue(1);

  if (!banner) {
    return (
      <View style={styles.page}>
        <StatusBar style="dark" />
        <View style={[styles.body, { paddingTop: barBottom + 16 }]}>{children}</View>
        <OrganizationTopBar {...bar} progress={solid} />
      </View>
    );
  }

  return (
    <View style={styles.page}>
      <StatusBar style={overBanner ? "light" : "dark"} />
      <Animated.ScrollView
        ref={scrollRef}
        scrollEventThrottle={16}
        style={styles.page}
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        refreshControl={refreshControl}
      >
        <View onLayout={(event) => setBannerHeight(event.nativeEvent.layout.height)}>{banner}</View>
        <View style={styles.body}>
          <PullProvider value={context}>{children}</PullProvider>
        </View>
      </Animated.ScrollView>
      <OrganizationTopBar {...bar} progress={progress} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Palette.pageBackground },
  body: {
    gap: 12,
    paddingHorizontal: 16,
    width: "100%",
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: "center",
  },
});
