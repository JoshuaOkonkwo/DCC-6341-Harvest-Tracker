import { version } from "expo/package.json";
import { Image } from "expo-image";
import { StyleSheet } from "react-native";

import { ThemedText } from "./themed-text";
import { ThemedView } from "./themed-view";

export function WebBadge() {
  return (
    <ThemedView style={styles.container}>
      <ThemedText style={styles.versionText}>v{version}</ThemedText>
      <Image source={require("@/assets/images/expo-badge-white.png")} style={styles.badgeImage} />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
    alignItems: "center",
    gap: 4,
  },
  versionText: {
    textAlign: "center",
  },
  badgeImage: {
    width: 123,
    aspectRatio: 123 / 24,
  },
});
