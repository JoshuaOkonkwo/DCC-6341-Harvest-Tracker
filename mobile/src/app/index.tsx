import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { Platform, StyleSheet } from "react-native";

import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Button } from "@/components/ui/button";
import { WebBadge } from "@/components/web-badge";
import { SignInReason } from "@/features/auth/sign-in-reason";
import { Palette } from "@/constants/palette";
import { Spacing } from "@/constants/theme";

export default function LandingScreen() {
  const router = useRouter();

  return (
    <ThemedView style={styles.container}>
      <ThemedView style={styles.container}>
        <Image
          source={require("@/assets/images/Cultured AG logo.png")}
          style={styles.logo}
          contentFit="contain"
          accessibilityLabel="Cultured AG"
        />
        <ThemedText type="onboarding" style={{ textAlign: "center" }}>
          Harvest Tracker
        </ThemedText>

        <ThemedText type="body" color={Palette.secondaryText} style={{ textAlign: "center" }}>
          Grow with intention, one quiet check-in at a time.
        </ThemedText>
      </ThemedView>

      <ThemedView style={styles.buttonContainer}>
        <SignInReason lead="Log in or create an account" />
        <Button label="Sign Up" onPress={() => router.navigate("/signup")} />
        <Button label="Log In" variant="secondary" onPress={() => router.navigate("/login")} />
      </ThemedView>

      {Platform.OS === "web" && <WebBadge />}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  logo: {
    width: 220,
    maxWidth: "100%",
    aspectRatio: 1666 / 944,
  },
  container: {
    flex: 1,
    paddingHorizontal: Spacing.xl,
    justifyContent: "center",
    alignItems: "center",
    flexDirection: "column",
    gap: Spacing.xxl,
  },
  buttonContainer: {
    gap: Spacing.md,
    paddingVertical: Spacing.xl,
    width: "100%",
  },
});
