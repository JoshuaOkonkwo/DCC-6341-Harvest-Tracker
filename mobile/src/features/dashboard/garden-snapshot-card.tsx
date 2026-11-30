import { Ionicons } from "@react-native-vector-icons/ionicons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";

// A row of Recent activity: what it opens, the line under it, and what a screen reader hears.
export type ActivityRow = {
  id: string;
  title: string;
  detail: string;
  accessibilityLabel: string;
  onPress: () => void;
};

// Recent activity as rows in one card (a leaf icon, the name, a line under it, and Open with a
// chevron): the latest planting in each recently active garden, or the newest garden before
// anything's been recorded.
export function RecentActivity({ rows }: { rows: ActivityRow[] }) {
  return (
    <View style={styles.list}>
      {rows.map((row, index) => (
        <Pressable
          key={row.id}
          accessibilityRole="button"
          accessibilityLabel={row.accessibilityLabel}
          onPress={row.onPress}
          style={({ pressed }) => [
            styles.row,
            index > 0 && styles.divided,
            pressed && styles.pressed,
          ]}
        >
          <View style={styles.icon}>
            <Ionicons name="leaf-outline" size={20} color={Palette.actionGreen} />
          </View>
          <View style={styles.content}>
            <Text style={styles.name} numberOfLines={1}>
              {row.title}
            </Text>
            <Text style={styles.description} numberOfLines={1}>
              {row.detail}
            </Text>
          </View>
          <Text style={styles.open}>Open</Text>
          <Ionicons name="chevron-forward" size={17} color={Palette.forest} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.white,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 64,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Palette.supportingBorder },
  pressed: { backgroundColor: Palette.paleGreen },
  icon: { padding: 9, borderRadius: 12, backgroundColor: Palette.selectedGreen },
  content: { flex: 1 },
  name: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  description: { color: Palette.secondaryText, fontSize: 12, marginTop: 3 },
  open: { color: Palette.forest, fontSize: 12, fontWeight: "600" },
});
