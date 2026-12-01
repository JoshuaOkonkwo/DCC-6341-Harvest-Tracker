import { Ionicons } from "@react-native-vector-icons/ionicons";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { Palette } from "@/constants/palette";

import { Button } from "./button";
import { Confetti } from "./confetti";
import { Sheet } from "./sheet";

type SuccessDialogProps = {
  visible: boolean;
  title: string;
  // What the result means, e.g. "You're the owner of this organization."
  outcome: string;
  // Optional supporting context under the outcome.
  detail?: string;
  actionLabel: string;
  // The one way forward. Android's back button does the same, so the dialog never just vanishes.
  onAction: () => void;
  // Confetti to celebrate: a burst from behind the success mark, or for a big moment, such as a
  // harvest, the burst and then cannons from the bottom corners of the screen.
  confetti?: "burst" | "big";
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
  confetti,
}: SuccessDialogProps) {
  const { height } = useWindowDimensions();
  // Mounted with the dialog, so it plays each time the dialog shows.
  const playing = visible ? confetti : undefined;
  // The cannons fire up and in, reaching about halfway up the screen.
  const cannon = {
    count: 40,
    spread: 12,
    distance: [height * 0.75, height * 1] as [number, number],
    fall: [height * 0.75, height * 0.95] as [number, number],
    delayMs: 400,
    durationMs: 2400,
  };
  const cannons =
    playing === "big" ? (
      <>
        <Confetti {...cannon} direction={25} style={styles.leftCorner} />
        <Confetti {...cannon} direction={-25} style={styles.rightCorner} />
      </>
    ) : null;
  return (
    <Sheet visible={visible} onClose={onAction} style={styles.surface} overlay={cannons}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.mark}
      >
        {playing ? <Confetti /> : null}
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
    </Sheet>
  );
}

const styles = StyleSheet.create({
  // ui-spec.md, section 6: 342 × 342, 24 px padding, a pale-green border, content centered.
  surface: {
    maxWidth: 342,
    minHeight: 342,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    borderWidth: 1,
    borderColor: Palette.selectedGreen,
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
  leftCorner: { left: 0, bottom: 0 },
  rightCorner: { right: 0, bottom: 0 },
});
