import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Alert, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Spacing } from "@/constants/theme";
import { supabase } from "@/lib/supabase";

export default function ProfileScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleSignOut() {
    if (loading) return;

    setLoading(true);

    try {
      const { error } = await supabase.auth.signOut({
        scope: "local",
      });

      if (error) throw error;

      // Clear any cached user-specific application data here.

      router.replace("/");
    } catch (error) {
      console.error("Sign out failed:", error);

      Alert.alert("Sign out failed", "Unable to sign out. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <ThemedView style={styles.container}>
      <ThemedText>This is the Profile page</ThemedText>
      <View style={styles.actions}>
        <Button label="Sign out" variant="secondary" onPress={handleSignOut} loading={loading} />
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: Spacing.lg,
  },
  actions: {
    alignSelf: "stretch",
    paddingHorizontal: Spacing.xl,
  },
});
