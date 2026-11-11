import type { ReactNode } from "react";
import { Platform, ScrollView, StyleSheet, View } from "react-native";

import { Palette } from "@/constants/palette";

// The same width as MaxContentWidth in constants/theme.ts. It isn't imported from there because that
// file pulls in a web-only stylesheet, which these components shouldn't depend on.
const MAX_CONTENT_WIDTH = 800;

type ScreenProps = {
  // Stays put above the scrolling content. Tab screens, which have no navigation header, pass a
  // PageHeader here so their content starts below the status bar.
  header?: ReactNode;
  // Centers short content on the page, such as the sign-in form.
  centered?: boolean;
  children: ReactNode;
};

// A page on the app canvas, scrolling when its content is long. On iOS 26 the navigation header is
// see-through and the page sits under it, so the content starts below the header and scrolls
// beneath it.
export function Screen({ header, centered, children }: ScreenProps) {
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
    >
      {children}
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
