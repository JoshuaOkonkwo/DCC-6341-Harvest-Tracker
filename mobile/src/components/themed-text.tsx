import { StyleSheet, Text, type TextProps } from "react-native";

import { Palette } from "@/constants/palette";
import { Typography } from "@/constants/theme";

type TextType =
  | "onboarding"
  | "dialogTitle"
  | "pageTitle"
  | "formIntro"
  | "sectionTitle"
  | "body"
  | "label"
  | "helper"
  | "navigation";

export type ThemedTextProps = TextProps & {
  type?: TextType;
  color?: string;
};

export function ThemedText({ style, type = "body", color, ...rest }: ThemedTextProps) {
  return (
    <Text style={[styles.base, Typography[type], color ? { color } : undefined, style]} {...rest} />
  );
}

const styles = StyleSheet.create({
  base: {
    color: Palette.forest,
  },
});
