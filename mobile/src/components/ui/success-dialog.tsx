import { Ionicons } from "@react-native-vector-icons/ionicons";
import { Modal, StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";

import { Button } from "./button";

type SuccessDialogProps = {
  visible: boolean;
  title: string;
  // What the result means, e.g. "You are the manager of this organization."
  outcome: string;
  // Optional supporting context under the outcome.
  detail?: string;
  actionLabel: string;
  // The one way forward. Android's back button does the same, so the dialog never just vanishes.
  onAction: () => void;
};

// Success dialog from ui-spec.md, section 6: confirm the result, say what it means, and offer one
// way forward with no competing actions.
export function SuccessDialog({
  visible,
  title,
  outcome,
  detail,
  actionLabel,
  onAction,
}: SuccessDialogProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onAction}>
      <View style={styles.scrim}>
        <View accessibilityViewIsModal style={styles.surface}>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={styles.mark}
          >
            <Ionicons name="checkmark" size={36} color={Palette.actionGreen} />
          </View>
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          <Text style={styles.outcome}>{outcome}</Text>
          {detail ? <Text style={styles.detail}>{detail}</Text> : null}
          <View style={styles.action}>
            <Button label={actionLabel} onPress={onAction} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: Palette.scrim,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  surface: {
    width: "100%",
    maxWidth: 342,
    minHeight: 342,
    justifyContent: "center",
    alignItems: "center",
    gap: 12,
    padding: 24,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: Palette.selectedGreen,
    backgroundColor: Palette.white,
  },
  mark: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: Palette.selectedGreen,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: Palette.forest, fontSize: 24, fontWeight: "700", textAlign: "center" },
  outcome: { color: Palette.deepGreen, fontSize: 16, fontWeight: "600", textAlign: "center" },
  detail: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21, textAlign: "center" },
  action: { alignSelf: "stretch", marginTop: 8 },
});
