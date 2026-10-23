import { StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";

import { Button } from "./button";

type ConfirmPanelProps = {
  question: string;
  confirmLabel: string;
  // Names what is being confirmed, since a list shows one of these per row.
  confirmAccessibilityLabel: string;
  cancelAccessibilityLabel: string;
  // While the confirmed action is being carried out, neither answer can be given again.
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

// An inline "are you sure?" for a destructive action. It is used instead of Alert, which isn't
// documented for the web.
export function ConfirmPanel({
  question,
  confirmLabel,
  confirmAccessibilityLabel,
  cancelAccessibilityLabel,
  busy,
  onConfirm,
  onCancel,
}: ConfirmPanelProps) {
  return (
    <View style={styles.panel}>
      <Text style={styles.question}>{question}</Text>
      <Button
        label={confirmLabel}
        accessibilityLabel={confirmAccessibilityLabel}
        variant="destructive"
        loading={busy}
        onPress={onConfirm}
      />
      <Button
        label="Cancel"
        accessibilityLabel={cancelAccessibilityLabel}
        variant="secondary"
        disabled={busy}
        onPress={onCancel}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 12 },
  question: { color: Palette.forest, fontSize: 14, lineHeight: 21 },
});
