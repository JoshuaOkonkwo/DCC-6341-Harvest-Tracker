import { Ionicons } from "@react-native-vector-icons/ionicons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Palette } from "@/constants/palette";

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
      {action ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action.accessibilityLabel}
          hitSlop={4}
          onPress={action.onPress}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
        >
          <Ionicons name="add" size={18} color={Palette.deepGreen} />
          <Text style={styles.actionLabel}>{action.label}</Text>
        </Pressable>
      ) : null}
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
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 44,
    paddingLeft: 12,
    paddingRight: 16,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.white,
  },
  pressed: { backgroundColor: Palette.paleGreen },
  actionLabel: { color: Palette.deepGreen, fontSize: 14, fontWeight: "600" },
});
