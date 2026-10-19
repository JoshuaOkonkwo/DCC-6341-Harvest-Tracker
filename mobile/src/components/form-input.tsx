import React, { useState } from "react";
import { TextInput, Pressable, StyleSheet, type TextInputProps } from "react-native";
import { Ionicons } from "@react-native-vector-icons/ionicons";
import { ThemedText } from "@/components/themed-text";
import { Colors, Radius, Sizes, Spacing, Typography } from "@/constants/theme";
import { ThemedView } from "./themed-view";

type FormInputProps = TextInputProps & {
  label: string;
  error?: string;
  helperText?: string;
  showPasswordToggle?: boolean;
};

export default function FormInput({
  label,
  error,
  helperText,
  showPasswordToggle = false,
  style,
  onFocus,
  onBlur,
  secureTextEntry,
  ...rest
}: FormInputProps) {
  const [focused, setFocused] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);

  const isPassword = secureTextEntry === true;

  return (
    <ThemedView style={styles.container}>
      <ThemedText type="label">
        {label}
      </ThemedText>

      <ThemedView
        style={[
          styles.inputContainer,
          focused && styles.focused,
          error ? styles.error : undefined,
        ]}
      >
        <TextInput
          {...rest}
          secureTextEntry={
            isPassword && !passwordVisible
          }
          placeholderTextColor={Colors.textSecondary}
          selectionColor={Colors.primary}
          accessibilityLabel={label}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={[styles.input, style]}
        />

        {isPassword && showPasswordToggle && (
          <Pressable
            onPress={() =>
              setPasswordVisible(!passwordVisible)
            }
            accessibilityRole="button"
            accessibilityLabel={
              passwordVisible
                ? "Hide password"
                : "Show password"
            }
            hitSlop={8}
            style={styles.visibilityButton}
          >
            <Ionicons
              name={
                passwordVisible
                  ? "eye-off-outline"
                  : "eye-outline"
              }
              size={22}
              color={Colors.primaryDark}
            />
          </Pressable>
        )}
      </ThemedView>

      {error ? (
        <ThemedText
          type="helper"
          color={Colors.error}
        >
          {error}
        </ThemedText>
      ) : helperText ? (
        <ThemedText
          type="helper"
          color={Colors.textSecondary}
        >
          {helperText}
        </ThemedText>
      ) : null}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.sm,
  },

  inputContainer: {
    height: Sizes.accountInput,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.lg,
  },

  input: {
    flex: 1,
    minWidth: 0,
    height: "100%",
    color: Colors.text,
    fontSize: Typography.body.fontSize,
    paddingVertical: 0,
  },

  visibilityButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },

  focused: {
    borderColor: Colors.primary,
    borderWidth: 2,
  },

  error: {
    backgroundColor: Colors.invalidFill,
    borderColor: Colors.errorBorder,
    borderWidth: 2,
  },
});
