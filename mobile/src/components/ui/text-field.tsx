import { Ionicons } from "@react-native-vector-icons/ionicons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";

import { Palette } from "@/constants/palette";

import { ErrorNote } from "./error-note";

type TextFieldProps = Pick<
  TextInputProps,
  | "value"
  | "onChangeText"
  | "placeholder"
  | "keyboardType"
  | "autoCapitalize"
  | "autoComplete"
  | "multiline"
  | "secureTextEntry"
> & {
  label: string;
  optional?: boolean;
  helper?: string;
  error?: string;
  // "garden" for garden data, "account" for sign-up and log-in. See ui-spec.md, section 5.
  size?: "garden" | "account";
};

// Text field from ui-spec.md, section 5: the label sits outside the field, optional fields are
// marked, and an error is shown in words next to an invalid-state field. A secureTextEntry field
// gets a button to show or hide what was typed.
export function TextField({
  label,
  optional,
  helper,
  error,
  size = "garden",
  secureTextEntry,
  ...input
}: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);

  return (
    <View style={styles.field}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>{label}</Text>
        {optional ? <Text style={styles.optional}>Optional</Text> : null}
      </View>
      <View>
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={Palette.subtleIcon}
          secureTextEntry={secureTextEntry && !revealed}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[
            styles.input,
            size === "account" && styles.account,
            input.multiline && styles.multiline,
            secureTextEntry && styles.withToggle,
            focused && styles.focused,
            error ? styles.invalid : undefined,
          ]}
          {...input}
        />
        {secureTextEntry ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              revealed ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`
            }
            hitSlop={8}
            onPress={() => setRevealed(!revealed)}
            style={styles.toggle}
          >
            <Ionicons
              name={revealed ? "eye-off-outline" : "eye-outline"}
              size={22}
              color={Palette.deepGreen}
            />
          </Pressable>
        ) : null}
      </View>
      {helper && !error ? <Text style={styles.helper}>{helper}</Text> : null}
      {error ? <ErrorNote message={error} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  labelRow: { flexDirection: "row", alignItems: "baseline", gap: 6 },
  label: { color: Palette.forest, fontSize: 13, fontWeight: "600" },
  optional: { color: Palette.secondaryText, fontSize: 12 },
  input: {
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.paleGreen,
    color: Palette.forest,
    fontSize: 14,
    paddingHorizontal: 14,
  },
  account: {
    minHeight: 56,
    borderRadius: 16,
    backgroundColor: Palette.white,
    paddingHorizontal: 16,
  },
  multiline: { minHeight: 64, paddingVertical: 10, textAlignVertical: "top" },
  withToggle: { paddingRight: 52 },
  focused: { borderColor: Palette.actionGreen },
  invalid: { backgroundColor: Palette.invalidFill, borderColor: Palette.errorOutline },
  toggle: {
    position: "absolute",
    right: 4,
    top: 0,
    bottom: 0,
    width: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  helper: { color: Palette.secondaryText, fontSize: 11, lineHeight: 15 },
});
