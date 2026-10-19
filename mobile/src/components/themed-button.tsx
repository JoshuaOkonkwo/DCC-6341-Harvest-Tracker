import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, StyleProp, ViewStyle } from "react-native";
import { ThemedText } from "@/components/themed-text";
import { Colors, Radius, Sizes } from "@/constants/theme";

type ButtonProps = {
  title: string;
  onPress: () => void;
  variant?: "primary" | "secondary";
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function ThemedButton({
  title,
  onPress,
  variant = "primary",
  disabled = false,
  loading = false,
  style,
}: ButtonProps) {
  const isPrimary = variant === "primary";
  const isDisabled = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityState={{
        disabled: isDisabled,
        busy: loading,
      }}
      style={({ pressed }) => [
        styles.button,
        isPrimary ? styles.primary : styles.secondary,
        isDisabled && styles.disabled,
        pressed && !isDisabled && styles.pressed,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          color={Colors.textSecondary}
        />
      ) : (
        <ThemedText
          type="body"
          color={
            isDisabled
              ? Colors.textSecondary
              : isPrimary
                ? Colors.surface
                : Colors.primaryDark
          }
          style={[
            styles.text,
            isPrimary
              ? styles.primaryText
              : styles.secondaryText,
          ]}
        >
          {title}
        </ThemedText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    borderRadius: Radius.lg,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
  },

  primary: {
    height: Sizes.primaryButton,
    backgroundColor: Colors.primary,
  },

  secondary: {
    height: Sizes.secondaryButton,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },

  text: {
    textAlign: "center",
  },

  primaryText: {
    fontSize: 16,
    fontWeight: "700",
  },

  secondaryText: {
    fontSize: 14,
    fontWeight: "600",
  },

  disabled: {
    backgroundColor: Colors.border,
    borderColor: Colors.border,
  },

  disabledText: {
    color: "#6A7D72",
  },

  pressed: {
    opacity: 0.8,
  },
});
