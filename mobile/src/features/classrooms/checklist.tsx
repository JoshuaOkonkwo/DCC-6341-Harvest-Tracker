import { Pressable, StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";

export type ChecklistItem = { id: string; label: string; detail?: string };

// A list of things to tick, for choosing several at once. Each row is a checkbox a screen reader
// announces with its state.
export function Checklist({
  items,
  selected,
  onToggle,
}: {
  items: ChecklistItem[];
  selected: Set<string>;
  onToggle: (id: string) => void;
}) {
  return (
    <View style={styles.list}>
      {items.map((item) => {
        const checked = selected.has(item.id);
        return (
          <Pressable
            key={item.id}
            accessibilityRole="checkbox"
            accessibilityLabel={item.detail ? `${item.label}, ${item.detail}` : item.label}
            accessibilityState={{ checked }}
            onPress={() => onToggle(item.id)}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <View style={[styles.box, checked && styles.boxChecked]}>
              {checked ? <Text style={styles.tick}>✓</Text> : null}
            </View>
            <View style={styles.text}>
              <Text style={styles.label}>{item.label}</Text>
              {item.detail ? <Text style={styles.detail}>{item.detail}</Text> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.border,
  },
  pressed: { backgroundColor: Palette.paleGreen },
  box: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: Palette.supportingBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  boxChecked: { backgroundColor: Palette.actionGreen, borderColor: Palette.actionGreen },
  tick: { color: Palette.white, fontSize: 14, fontWeight: "700" },
  text: { flex: 1, gap: 2 },
  label: { color: Palette.forest, fontSize: 15, fontWeight: "500" },
  detail: { color: Palette.secondaryText, fontSize: 12 },
});
