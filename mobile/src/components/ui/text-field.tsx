import { Ionicons } from "@react-native-vector-icons/ionicons";
import { useState, type ComponentRef, type Ref } from "react";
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
  | "autoCorrect"
  | "multiline"
  | "secureTextEntry"
> & {
  label: string;
  optional?: boolean;
  helper?: string;
  error?: string;
  // "garden" for garden data, "account" for sign-up and log-in. See ui-spec.md, section 5.
  size?: "garden" | "account";
  // The most characters allowed. Typing stops at the limit. A multiline field also shows a count
  // next to the label, since notes and descriptions can get long; a single-line one's limit is far
  // more than it needs, so a count would only be noise.
  maxLength?: number;
  // Moves on to the next field, usually by focusing it. Given, the keyboard's Return key says Next
  // and calls it; otherwise a single-line field's says Done and closes the keyboard. Number pads on
  // iOS have no Return key, so neither applies to them.
  onNext?: () => void;
  // The input itself, so another field's onNext can focus it.
  ref?: Ref<TextFieldInput>;
};

// What a TextField's ref points at: the input, which can be focused.
export type TextFieldInput = ComponentRef<typeof TextInput>;

// Text field from ui-spec.md, section 5: the label sits outside the field, optional fields are
// marked, and an error is shown in words next to an invalid-state field. A secureTextEntry field
// gets a button to show or hide what was typed. A multiline field with maxLength counts its
// characters.
export function TextField({
  label,
  optional,
  helper,
  error,
  size = "garden",
  secureTextEntry,
  maxLength,
  onNext,
  ref,
  ...input
}: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const length = input.value?.length ?? 0;
  const over = maxLength !== undefined && length > maxLength;
  // Return makes a new line in a multiline field, so only single-line fields move on with it.
  const singleLine = !input.multiline;
  const counted = maxLength !== undefined && !singleLine;

  return (
    <View style={styles.field}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>{label}</Text>
        {optional ? <Text style={styles.optional}>Optional</Text> : null}
        {counted ? (
          <Text
            accessibilityLabel={`${length} of ${maxLength} characters`}
            style={[styles.count, over && styles.countOver]}
          >
            {`${length}/${maxLength}`}
          </Text>
        ) : null}
      </View>
      <View>
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          returnKeyType={singleLine ? (onNext ? "next" : "done") : undefined}
          // Next keeps the keyboard up while focus moves, so it doesn't drop and come back.
          submitBehavior={singleLine && onNext ? "submit" : undefined}
          onSubmitEditing={singleLine && onNext ? () => onNext() : undefined}
          placeholderTextColor={Palette.subtleIcon}
          secureTextEntry={secureTextEntry && !revealed}
          // A value already over the limit (saved before the limit was lowered) is left alone:
          // Android would cut it short. It only stops at the limit once it's within it.
          maxLength={over ? undefined : maxLength}
          // Phones autofill fields they guess the purpose of (iOS took Quantity for one) and tint
          // filled ones yellow. Only fields that ask for it, through autoComplete (email and
          // password), get autofill: Android skips the rest, and iOS is told they have no purpose.
          importantForAutofill={input.autoComplete ? "auto" : "no"}
          textContentType={input.autoComplete ? undefined : "none"}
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
  count: { marginLeft: "auto", color: Palette.secondaryText, fontSize: 11 },
  countOver: { color: Palette.errorText, fontWeight: "600" },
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
  // Grows with what's typed up to about seven lines, then scrolls inside, so long notes don't push
  // the rest of the form down the screen.
  multiline: { minHeight: 64, maxHeight: 160, paddingVertical: 10, textAlignVertical: "top" },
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
