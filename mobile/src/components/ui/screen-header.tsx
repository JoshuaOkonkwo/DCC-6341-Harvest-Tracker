import { Platform } from "react-native";

import { Palette } from "@/constants/palette";

// How every navigation header looks: the title in forest green, the back arrow and buttons in
// action green, no line under it, and no long back label. iOS keeps its own see-through bar.
// Android and the web get the page's color.
export const headerOptions = {
  headerTintColor: Palette.actionGreen,
  headerTitleStyle: { color: Palette.forest },
  headerLargeTitleStyle: { color: Palette.forest },
  headerShadowVisible: false,
  headerBackButtonDisplayMode: "minimal",
  ...(Platform.OS === "ios" ? {} : { headerStyle: { backgroundColor: Palette.pageBackground } }),
} as const;
