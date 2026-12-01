import type { ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { Palette } from "@/constants/palette";

type SheetProps = {
  visible: boolean;
  // Android's back button. Usually the same as the sheet's own Cancel or Close.
  onClose: () => void;
  // Overrides for the white card, such as a success dialog's fixed size.
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
  // Drawn over the whole screen, card included, such as confetti. It mustn't take taps.
  overlay?: ReactNode;
};

// A white card over a dimmed page (ui-spec.md, section 6's scrim), for pickers and dialogs. Screen
// readers stay inside it while it's open.
export function Sheet({ visible, onClose, style, children, overlay }: SheetProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {/* Moves the card up when the keyboard opens, so a field in it stays in view. Android resizes the
          window by itself. */}
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.scrim}
      >
        <View accessibilityViewIsModal style={[styles.card, style]}>
          {children}
        </View>
        {overlay}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: Palette.scrim,
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  card: {
    width: "100%",
    maxWidth: 480,
    maxHeight: "85%",
    gap: 12,
    padding: 16,
    borderRadius: 24,
    backgroundColor: Palette.white,
  },
});
