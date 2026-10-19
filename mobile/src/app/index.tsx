import * as Device from "expo-device";
import { useRouter } from "expo-router";
import { Platform, StyleSheet } from "react-native";

import { AnimatedIcon } from "@/components/animated-icon";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { ThemedButton } from "@/components/themed-button";
import { WebBadge } from "@/components/web-badge";
import { Colors, Spacing } from "@/constants/theme";

export default function LandingScreen() {
  const router = useRouter();

  return (
    <ThemedView style={styles.container} >
        <ThemedView style={styles.container}>
          <AnimatedIcon />
          <ThemedText type="onboarding" style={{ textAlign: "center" }} >
            Harvest Tracker
          </ThemedText>

          <ThemedText type="body" color={Colors.textSecondary} style={{ textAlign: "center" }}>
            Grow with intention, one quiet check-in at a time.
          </ThemedText>
        </ThemedView>

        <ThemedView style={styles.buttonContainer}>
          <ThemedButton title="Sign Up" onPress={() => router.navigate("/signup")} />
          <ThemedButton title="Log In" variant="secondary" onPress={() => router.navigate("/login")} />
        </ThemedView>

        {Platform.OS === "web" && <WebBadge />}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: Spacing.xl,
    justifyContent: "center",
    alignItems: "center",
    flexDirection: "column",
    gap: Spacing.xxl
  },
  buttonContainer: {
    gap: Spacing.md,
    paddingVertical: Spacing.xl,
    width: "100%",
  },
  title: {
    textAlign: "center",
  },
  code: {
    textTransform: "uppercase",
  },
});