import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Palette } from "@/constants/palette";

import { AddButton } from "./add-button";

type HeaderAction = {
  // The short word on the pill, e.g. "New".
  label: string;
  // What a screen reader says, e.g. "Create organization".
  accessibilityLabel: string;
  onPress: () => void;
};

type PageHeaderProps = {
  title: string;
  action?: HeaderAction;
};

// The top of a tab screen, which has no navigation header of its own: a page title (ui-spec.md,
// section 2) and an optional compact add action beside it. It starts below the status bar and any
// notch, so nothing on the screen is drawn underneath them. Pass it to Screen as `header`.
export function PageHeader({ title, action }: PageHeaderProps) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
      <Text accessibilityRole="header" style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      {action ? <AddButton {...action} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 8,
    backgroundColor: Palette.pageBackground,
  },
  title: { flex: 1, color: Palette.forest, fontSize: 22, fontWeight: "500" },
});
