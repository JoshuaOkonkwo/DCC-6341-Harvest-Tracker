import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";

import { ConfirmPanel } from "./confirm-panel";
import { ErrorNote } from "./error-note";

type DeleteSectionProps = {
  // "Delete harvest".
  label: string;
  // "Delete this harvest? This also deletes its photos, and it can't be undone."
  question: string;
  // Deletes the record, then leaves the screen. If it rejects, the reason is shown here.
  onDelete: () => Promise<unknown>;
};

// The last thing on a record's edit screen: a red text button that asks to confirm in place before
// deleting. Kept apart from Save and Cancel, and out of the record's card, so it is never pressed on
// the way to something else.
export function DeleteSection({ label, question, onDelete }: DeleteSectionProps) {
  const [confirming, setConfirming] = useState(false);
  const removing = useAction();

  return (
    <View style={styles.section}>
      {confirming ? (
        <>
          <ConfirmPanel
            question={question}
            confirmLabel="Yes, delete"
            confirmAccessibilityLabel={`Yes, ${label.toLowerCase()}`}
            cancelAccessibilityLabel={`Don't ${label.toLowerCase()}`}
            busy={removing.busy}
            onConfirm={() => void removing.run(onDelete)}
            onCancel={() => setConfirming(false)}
          />
          {removing.error ? <ErrorNote message={removing.error} /> : null}
        </>
      ) : (
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => {
            removing.clearError();
            setConfirming(true);
          }}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        >
          <Text style={styles.label}>{label}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8, paddingTop: 8 },
  button: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.6 },
  label: { color: Palette.destructive, fontSize: 15, fontWeight: "600" },
});
