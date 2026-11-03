import { StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";

import { Palette } from "@/constants/palette";

import { ErrorNote } from "./error-note";

type TextFieldProps = Pick<
  TextInputProps,
  "value" | "onChangeText" | "placeholder" | "keyboardType" | "autoCapitalize" | "multiline"
> & {
  label: string;
  optional?: boolean;
  helper?: string;
  error?: string;
};

// Garden data field from ui-spec.md, section 5: the label sits outside the field, optional fields
// are marked, and an error is shown in words next to an invalid-state field.
export function TextField({ label, optional, helper, error, ...input }: TextFieldProps) {
  return (
    <View style={styles.field}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>{label}</Text>
        {optional ? <Text style={styles.optional}>Optional</Text> : null}
      </View>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={Palette.subtleIcon}
        style={[
          styles.input,
          input.multiline && styles.multiline,
          error ? styles.invalid : undefined,
        ]}
        {...input}
      />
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
  multiline: { minHeight: 64, paddingVertical: 10, textAlignVertical: "top" },
  invalid: { backgroundColor: Palette.invalidFill, borderColor: Palette.errorOutline },
  helper: { color: Palette.secondaryText, fontSize: 11, lineHeight: 15 },
});
