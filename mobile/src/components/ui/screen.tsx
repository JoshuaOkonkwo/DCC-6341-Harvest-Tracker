import type { ReactNode } from "react";
import { Platform, ScrollView, StyleSheet, View } from "react-native";

import { Palette } from "@/constants/palette";

import { PullProvider, usePullToRefresh, type Refreshable } from "./pull-to-refresh";

// The same width as MaxContentWidth in constants/theme.ts. It isn't imported from there because that
// file pulls in a web-only stylesheet, which these components shouldn't depend on.
const MAX_CONTENT_WIDTH = 800;

type ScreenProps = {
  // Stays put above the scrolling content. Tab screens, which have no navigation header, pass a
  // PageHeader here so their content starts below the status bar.
  header?: ReactNode;
  // Centers short content on the page, such as the sign-in form.
  centered?: boolean;
  // What pulling the page down refreshes, for pages that show records. Forms leave it out, so a
  // pull can't throw away what someone typed. Sections inside the page join in with
  // useRefreshOnPull. An empty list turns it on for a page whose data is all in sections.
  refresh?: Refreshable[];
  children: ReactNode;
};

// A page on the app canvas, scrolling when its content is long. On iOS 26 the navigation header is
// see-through and the page sits under it, so the content starts below the header and scrolls
// beneath it.
export function Screen({ header, centered, refresh, children }: ScreenProps) {
  const { refreshControl, context } = usePullToRefresh(refresh);

  const scroll = (
    <ScrollView
      style={styles.page}
      contentContainerStyle={[styles.content, centered && styles.centered]}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      // Dragging the page pulls the keyboard down: with the finger on iOS, at once on Android.
      keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
      // iOS: room for the keyboard, so a focused field below it scrolls into view.
      automaticallyAdjustKeyboardInsets
      refreshControl={refreshControl}
    >
      <PullProvider value={context}>{children}</PullProvider>
    </ScrollView>
  );

  if (!header) return scroll;

  return (
    <View style={styles.page}>
      <View style={styles.header}>{header}</View>
      {scroll}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Palette.pageBackground },
  header: { width: "100%", maxWidth: MAX_CONTENT_WIDTH, alignSelf: "center" },
  content: {
    gap: 12,
    padding: 16,
    width: "100%",
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: "center",
  },
  centered: { flexGrow: 1, justifyContent: "center" },
});
