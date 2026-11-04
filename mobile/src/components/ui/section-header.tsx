import { StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";

import { AddButton } from "./add-button";

type SectionHeaderProps = {
  title: string;
  // An add action beside the title, such as "+ Add" for a list of plantings.
  action?: { label: string; accessibilityLabel: string; onPress: () => void };
};

// The heading of a section on a page (ui-spec.md, section 2: 16 px bold), with an optional add
// action on the right, where people look for one.
export function SectionHeader({ title, action }: SectionHeaderProps) {
  return (
    <View style={styles.header}>
      <Text accessibilityRole="header" style={styles.title}>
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
    minHeight: 44,
    marginTop: 8,
  },
  title: { flex: 1, color: Palette.forest, fontSize: 16, fontWeight: "700" },
});
