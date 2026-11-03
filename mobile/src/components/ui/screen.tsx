import type { ReactNode } from "react";
import { ScrollView, StyleSheet } from "react-native";

import { Palette } from "@/constants/palette";

// The same width as MaxContentWidth in constants/theme.ts. It isn't imported from there because that
// file pulls in a web-only stylesheet, which these components shouldn't depend on.
const MAX_CONTENT_WIDTH = 800;

// A page on the app canvas, scrolling when its content is long. On iOS 26 the header is see-through
// and the page sits under it, so the content starts below the header and scrolls beneath it.
export function Screen({ children }: { children: ReactNode }) {
  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Palette.pageBackground },
  content: {
    gap: 12,
    padding: 16,
    width: "100%",
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: "center",
  },
});
