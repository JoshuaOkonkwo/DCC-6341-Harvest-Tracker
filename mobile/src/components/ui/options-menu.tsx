import { Ionicons } from "@react-native-vector-icons/ionicons";
import { Fragment, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";

import { Button } from "./button";
import { Sheet } from "./sheet";

export type MenuOption = {
  label: string;
  onPress: () => void;
  // A red label, for an action that removes something.
  destructive?: boolean;
};

// The gear at the right of a screen's top bar, which opens that screen's OptionsMenu. Put it in
// the screen's headerRight. label names what it holds, such as "Garden options".
export function OptionsButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.gear, pressed && styles.gearPressed]}
    >
      <Ionicons name="settings-outline" size={22} color={Palette.deepGreen} />
    </Pressable>
  );
}

type OptionsMenuProps = {
  visible: boolean;
  onClose: () => void;
  // What the options are for, such as the garden's name.
  title: string;
  options: MenuOption[];
  // Shown instead of the options, such as a confirmation for one of them.
  children?: ReactNode;
};

// A screen's less frequent actions (edit, settings, delete), listed on a white sheet over the page.
// Pressing an option doesn't close the menu by itself: the option decides, so it can ask to confirm
// in place first.
export function OptionsMenu({ visible, onClose, title, options, children }: OptionsMenuProps) {
  return (
    <Sheet visible={visible} onClose={onClose}>
      <Text accessibilityRole="header" numberOfLines={2} style={styles.title}>
        {title}
      </Text>
      {children ?? (
        <>
          <View style={styles.group}>
            {options.map((option, index) => (
              <Fragment key={option.label}>
                {index > 0 ? <View style={styles.divider} /> : null}
                <Pressable
                  accessibilityRole="button"
                  onPress={option.onPress}
                  style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                >
                  <Text style={[styles.label, option.destructive && styles.destructive]}>
                    {option.label}
                  </Text>
                </Pressable>
              </Fragment>
            ))}
          </View>
          <Button label="Close" variant="secondary" onPress={onClose} />
        </>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  gear: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  gearPressed: { opacity: 0.6 },
  title: { color: Palette.forest, fontSize: 18, fontWeight: "600" },
  group: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    overflow: "hidden",
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: Palette.border, marginLeft: 16 },
  row: { minHeight: 52, justifyContent: "center", paddingHorizontal: 16 },
  rowPressed: { backgroundColor: Palette.paleGreen },
  label: { color: Palette.forest, fontSize: 15, fontWeight: "500" },
  destructive: { color: Palette.destructive, fontWeight: "600" },
});
