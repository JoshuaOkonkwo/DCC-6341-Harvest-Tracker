// Typography, spacing, and sizes from docs/design/ui-spec.md. Colors live in palette.ts.

import "@/global.css";

import { Platform } from "react-native";

export const Typography = {
  onboarding: {
    fontSize: 32,
    lineHeight: 36.5,
    fontWeight: "700",
  },
  dialogTitle: {
    fontSize: 24,
    fontWeight: "700",
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: "500",
  },
  formIntro: {
    fontSize: 18,
    fontWeight: "700",
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
    fontWeight: "400",
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
  },
  helper: {
    fontSize: 11,
    lineHeight: 15.4,
    fontWeight: "400",
  },
  navigation: {
    fontSize: 10,
    fontWeight: "700",
  },
} as const;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 40,
} as const;

export const Radius = {
  sm: 8,
  md: 14,
  lg: 16,
  xl: 24,
  pill: 999,
} as const;

export const Sizes = {
  primaryButton: 56,
  secondaryButton: 48,
  accountInput: 56,
  gardenInput: 44,
  iconButton: 44,
  bottomNavigation: 78,
} as const;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: "system-ui",
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: "ui-serif",
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: "ui-rounded",
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: "ui-monospace",
  },
  default: {
    sans: "normal",
    serif: "serif",
    rounded: "normal",
    mono: "monospace",
  },
  web: {
    sans: "var(--font-display)",
    serif: "var(--font-serif)",
    rounded: "var(--font-rounded)",
    mono: "var(--font-mono)",
  },
});

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
