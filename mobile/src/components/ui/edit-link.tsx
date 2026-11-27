import { Ionicons } from "@react-native-vector-icons/ionicons";
import { Pressable, StyleSheet, Text } from "react-native";

import { Palette } from "@/constants/palette";

type EditLinkProps = {
  // What a screen reader hears, naming the record: "Edit the harvest on Jun 10, 2026".
  accessibilityLabel: string;
  onPress: () => void;
};

// A quiet "Edit" at the end of a record card's heading, for those allowed to change it. Deleting a
// record lives on its edit screen, so cards carry no destructive button.
export function EditLink({ accessibilityLabel, onPress }: EditLinkProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={10}
      onPress={onPress}
      style={({ pressed }) => [styles.link, pressed && styles.pressed]}
    >
      <Ionicons name="create-outline" size={16} color={Palette.actionGreen} />
      <Text style={styles.label}>Edit</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: { flexDirection: "row", alignItems: "center", gap: 4 },
  pressed: { opacity: 0.6 },
  label: { color: Palette.actionGreen, fontSize: 14, fontWeight: "600" },
});
