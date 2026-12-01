import { Ionicons } from "@react-native-vector-icons/ionicons";
import { Pressable, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Palette } from "@/constants/palette";

const SIZE = 56;

// Room to leave at the bottom of a page's content so the floating button doesn't cover its end.
export const FLOATING_BUTTON_SPACE = SIZE + 24;

type FloatingButtonProps = {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  // What a screen reader says, since the button shows only an icon.
  label: string;
  onPress: () => void;
};

// A round button floating over the bottom-right of a page, for its main action, such as writing a
// post. It sits above the home indicator. Put it next to the page's Screen, not inside it, so it
// stays put while the page scrolls.
export function FloatingButton({ icon, label, onPress }: FloatingButtonProps) {
  const insets = useSafeAreaInsets();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { bottom: insets.bottom + 16 },
        pressed && styles.pressed,
      ]}
    >
      <Ionicons name={icon} size={24} color={Palette.white} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    position: "absolute",
    right: 20,
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    backgroundColor: Palette.actionGreen,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  pressed: { opacity: 0.85 },
});
