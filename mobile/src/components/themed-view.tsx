import { View, type ViewProps } from "react-native";
import { Palette } from "@/constants/palette";

type ViewVariant = "background" | "surface" | "muted";

type ThemedViewProps = ViewProps & {
  variant?: ViewVariant;
};

export function ThemedView({ style, variant = "background", ...rest }: ThemedViewProps) {
  const backgroundColor = {
    background: Palette.pageBackground,
    surface: Palette.white,
    muted: Palette.paleGreen,
  }[variant];

  return <View style={[{ backgroundColor }, style]} {...rest} />;
}
