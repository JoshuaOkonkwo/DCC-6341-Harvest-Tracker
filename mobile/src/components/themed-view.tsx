import { View, type ViewProps } from "react-native";
import { Colors } from "@/constants/theme";

type ViewVariant =
  | "background"
  | "surface"
  | "muted";

type ThemedViewProps = ViewProps & {
  variant?: ViewVariant;
};

export function ThemedView({ style, variant = "background", ...rest }: ThemedViewProps) {
  const backgroundColor = {
    background: Colors.background,
    surface: Colors.surface,
    muted: Colors.surfaceMuted,
  }[variant];

  return (
    <View
      style={[{ backgroundColor }, style]}
      {...rest}
    />
  );
}