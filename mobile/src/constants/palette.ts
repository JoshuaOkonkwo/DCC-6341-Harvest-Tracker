// The Harvest Tracker colors by role. See docs/design/ui-spec.md, section 1.
export const Palette = {
  forest: "#173B2A",
  deepGreen: "#28533B",
  actionGreen: "#3F7B59",
  supportingGreen: "#5E9270",
  leafGreen: "#79A987",
  secondaryText: "#6A7D72",
  subtleIcon: "#91A198",
  border: "#DDE8DF",
  // Dashed outlines, such as an empty grid cell or the photo-upload prompt. See ui-spec.md.
  supportingBorder: "#BFD3C3",
  pageBackground: "#F3F8F2",
  paleGreen: "#EDF6EC",
  selectedGreen: "#DCEEDB",
  greenHighlight: "#CDE5D0",
  softGreen: "#EAF4EC",
  white: "#FFFFFF",
  // The forest green at 60% opacity, behind dialogs. See ui-spec.md, section 6.
  scrim: "#173B2A99",
  // Black at 90%, behind a photo shown full size: neutral, so a photo's greens and yellows read
  // true, with the page faintly behind. See ui-spec.md, section 1.
  photoBackdrop: "#000000E6",
  errorText: "#8F3F37",
  destructive: "#A24B43",
  errorOutline: "#B85448",
  errorBorder: "#E9B7B0",
  errorSurface: "#FBE9E6",
  invalidFill: "#FFF3F0",
  warningText: "#7A6030",
  warningSurface: "#F7EEDC",
  information: "#416B78",
  informationSurface: "#E8F1F5",
} as const;
