import { Pressable, StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";

import { AddButton } from "./add-button";

type SectionHeaderProps = {
  title: string;
  // An add action beside the title, such as "+ Add" for a list of plantings.
  action?: { label: string; accessibilityLabel: string; onPress: () => void };
  // A quiet text link beside the title that goes somewhere else, such as "See all 3".
  link?: { label: string; accessibilityLabel?: string; onPress: () => void };
};

// The heading of a section on a page (ui-spec.md, section 2: 16 px bold), with an optional add
// action, or a text link, on the right, where people look for one. With both, the link comes
// first, so a link that changes its words (Edit, then Done) never moves the add button.
export function SectionHeader({ title, action, link }: SectionHeaderProps) {
  return (
    <View style={styles.header}>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {link ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={link.accessibilityLabel}
          hitSlop={8}
          onPress={link.onPress}
          style={({ pressed }) => [styles.link, pressed && styles.pressed]}
        >
          <Text style={styles.linkText}>{link.label}</Text>
        </Pressable>
      ) : null}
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
  link: { minHeight: 44, minWidth: 44, justifyContent: "center", alignItems: "flex-end" },
  pressed: { opacity: 0.6 },
  linkText: { color: Palette.actionGreen, fontSize: 14, fontWeight: "600" },
});
