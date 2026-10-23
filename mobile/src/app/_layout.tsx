import { ActivityIndicator, View, Text, Pressable } from "react-native";
import { Stack } from "expo-router";

import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { ThemedText } from "@/components/themed-text";

function RootNavigator() {
  const {
    session,
    isLoading,
    profileStatus,
    retryProfile,
  } = useAuth();

  const isAuthenticated = !!session;
  const canAccessApp = isAuthenticated && profileStatus === "ready";

  // Initial session restoration or profile initialization
  if (
    isLoading ||
    (isAuthenticated && (
      profileStatus === "idle" ||
      profileStatus === "loading"
    ))
  ) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <ActivityIndicator size="large" />
        <Text>Preparing your account...</Text>
      </View>
    );
  }

  // Session exists, but profile initialization failed.
  if (isAuthenticated && profileStatus === "error") {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          alignItems: "center",
          padding: 24,
          gap: 16,
        }}
      >
        <ThemedText>Unable to load your profile.</ThemedText>

        <Pressable onPress={retryProfile}>
          <ThemedText>Try Again</ThemedText>
        </Pressable>

        <Pressable
          onPress={() => {
            void supabase.auth.signOut({ scope: "local" });
          }}
        >
          <ThemedText>Sign Out</ThemedText>
        </Pressable>
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      {/* Signed-out users */}
      <Stack.Protected guard={!isAuthenticated}>
        <Stack.Screen name="index" />
        <Stack.Screen name="login" />
        <Stack.Screen name="signup" />
      </Stack.Protected>

      {/* Signed-in users with initialized profiles */}
      <Stack.Protected guard={canAccessApp}>
        <Stack.Screen name="(tabs)" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <RootNavigator />
    </AuthProvider>
  );
}
