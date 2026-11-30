import { Ionicons } from "@react-native-vector-icons/ionicons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";

import { GardenSquare } from "./garden-square";
import type { GardenListItem } from "./types";

// "2 beds, 5 active plantings", or "No beds yet".
export function factsOf(garden: GardenListItem) {
  if (garden.bedCount === 0) return "No beds yet";
  const beds = `${garden.bedCount} ${garden.bedCount === 1 ? "bed" : "beds"}`;
  const plantings = `${garden.currentPlantingCount} active ${
    garden.currentPlantingCount === 1 ? "planting" : "plantings"
  }`;
  return `${beds}, ${plantings}`;
}

// Gardens as rows on one white card: each garden's colour square, its name, and how many beds and
// active plantings it has. Used on the Gardens tab and on an organization's page.
export function GardenRows({
  gardens,
  onOpen,
}: {
  gardens: GardenListItem[];
  onOpen: (gardenId: string) => void;
}) {
  return (
    <View style={styles.list}>
      {gardens.map((garden, index) => (
        <Pressable
          key={garden.id}
          testID={`garden-${garden.id}`}
          accessibilityRole="button"
          accessibilityLabel={`Open ${garden.name}`}
          onPress={() => onOpen(garden.id)}
          style={({ pressed }) => [
            styles.row,
            index > 0 && styles.divided,
            pressed && styles.pressed,
          ]}
        >
          <GardenSquare garden={garden} />
          <View style={styles.text}>
            <Text style={styles.name} numberOfLines={1}>
              {garden.name}
            </Text>
            <Text style={styles.facts} numberOfLines={1}>
              {factsOf(garden)}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={Palette.subtleIcon} />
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
    gap: 12,
    minHeight: 68,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Palette.supportingBorder },
  pressed: { backgroundColor: Palette.paleGreen },
  text: { flex: 1, gap: 3 },
  name: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  facts: { color: Palette.secondaryText, fontSize: 13 },
});
