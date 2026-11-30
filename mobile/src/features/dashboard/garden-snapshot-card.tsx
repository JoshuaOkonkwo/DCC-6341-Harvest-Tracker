import { Ionicons } from "@react-native-vector-icons/ionicons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";

import type { RecentGarden } from "./types";

type Props = {
  gardens: RecentGarden[];
  onOpen: (gardenId: string) => void;
};

// Recent activity: the gardens the person last recorded in, as rows in one card (a leaf icon, the
// name, how many current (unfinished) plantings it has, and Open with a chevron), each opening its garden.
export function RecentGardens({ gardens, onOpen }: Props) {
  return (
    <View style={styles.list}>
      {gardens.map((garden, index) => (
        <Pressable
          key={garden.id}
          accessibilityRole="button"
          accessibilityLabel={`Open ${garden.name}`}
          onPress={() => onOpen(garden.id)}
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
              {garden.name}
            </Text>
            <Text style={styles.description}>
              {garden.activePlantingCount}{" "}
              {garden.activePlantingCount === 1 ? "current planting" : "current plantings"}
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
