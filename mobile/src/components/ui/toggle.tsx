import { Pressable, StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";

type ToggleProps = {
  label: string;
  // A line under the label saying what turning it on does.
  description?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
};

// An on/off setting: the label and description on the left, the switch on the right, and the whole
// row pressable. The switch follows ui-spec.md, section 3: a 44 × 26 track, action green when on,
// with a 20 px white handle inset by 3 px. Screen readers hear it as a switch that is on or off.
export function Toggle({ label, description, value, onChange, disabled }: ToggleProps) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={description}
      accessibilityState={{ checked: value, disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={[styles.row, disabled && styles.disabled]}
    >
      <View style={styles.text}>
        <Text style={styles.label}>{label}</Text>
        {description ? <Text style={styles.description}>{description}</Text> : null}
      </View>
      <View style={[styles.track, value ? styles.trackOn : styles.trackOff]}>
        <View style={[styles.handle, value ? styles.handleOn : styles.handleOff]} />
      </View>
    </Pressable>
  );
}

const TRACK_WIDTH = 44;
const HANDLE = 20;
const INSET = 3;

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
  disabled: { opacity: 0.55 },
  text: { flex: 1, gap: 2 },
  label: { color: Palette.forest, fontSize: 14, fontWeight: "500" },
  description: { color: Palette.secondaryText, fontSize: 12, lineHeight: 17 },
  track: { width: TRACK_WIDTH, height: 26, borderRadius: 13, justifyContent: "center" },
  trackOn: { backgroundColor: Palette.actionGreen },
  trackOff: { backgroundColor: Palette.border },
  handle: {
    position: "absolute",
    width: HANDLE,
    height: HANDLE,
    borderRadius: HANDLE / 2,
    backgroundColor: Palette.white,
  },
  handleOn: { left: TRACK_WIDTH - HANDLE - INSET },
  handleOff: { left: INSET },
});
