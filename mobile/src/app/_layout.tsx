import { ActivityIndicator, View, Text, Pressable } from "react-native";
import { Stack, type Href } from "expo-router";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { ThemedText } from "@/components/themed-text";
import { headerOptions } from "@/components/ui/screen-header";
import { ToastHost } from "@/components/ui/toast";

function RootNavigator() {
  const { session, isLoading, profileStatus, retryProfile, pendingDestination } = useAuth();

  const isAuthenticated = !!session;
  const canAccessApp = isAuthenticated && profileStatus === "ready";

  // Initial session restoration or profile initialization
  if (isLoading || (isAuthenticated && (profileStatus === "idle" || profileStatus === "loading"))) {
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
    <Stack screenOptions={{ ...headerOptions, headerShown: false }}>
      {/* Signed-out users. Signing in leaves the user on one of these screens, so send them to
          the page a link was opening, or to Home: no signed-in screen lives at "/", and the default
          fallback would show Unmatched Route. Going straight there means Home never flashes first. */}
      <Stack.Protected
        guard={!isAuthenticated}
        redirectTo={(pendingDestination ?? "/home") as Href}
      >
        <Stack.Screen name="index" />
        {/* The native back button returns to the landing screen. With nothing behind (opened from a
            link), the platform shows none. */}
        <Stack.Screen name="login" options={{ headerShown: true, title: "" }} />
        <Stack.Screen name="signup" options={{ headerShown: true, title: "" }} />
        <Stack.Screen name="verify-email" />
      </Stack.Protected>

      {/* Signed-in users with initialized profiles. Expo Router leaves any route not listed in a
          Stack.Protected open, so every signed-in screen must be listed here. */}
      <Stack.Protected guard={canAccessApp} redirectTo="/">
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="harvest-reports" />
        <Stack.Screen name="edit-profile" options={{ headerShown: true, title: "Edit profile" }} />
        <Stack.Screen name="privacy" options={{ headerShown: true, title: "Privacy" }} />
        <Stack.Screen name="gardens/new" />
        <Stack.Screen name="gardens/[gardenId]/index" />
        <Stack.Screen name="gardens/[gardenId]/access" />
        <Stack.Screen name="gardens/[gardenId]/garden-beds/new" />
        <Stack.Screen name="garden-beds/[gardenBedId]/index" />
        <Stack.Screen name="garden-beds/[gardenBedId]/qr" />
        <Stack.Screen name="garden-beds/[gardenBedId]/plantings/new" />
        <Stack.Screen name="plantings/[plantingId]/index" />
        <Stack.Screen name="plantings/[plantingId]/edit" />
        <Stack.Screen name="plantings/[plantingId]/photos" />
        <Stack.Screen name="plantings/[plantingId]/observations/new" />
        <Stack.Screen name="plantings/[plantingId]/harvests/new" />
        <Stack.Screen name="plantings/[plantingId]/harvests/compare" />
        <Stack.Screen name="harvests/[harvestId]/edit" />
        <Stack.Screen name="observations/[observationId]/edit" />
        <Stack.Screen name="scan" />
        <Stack.Screen name="organizations/new" />
        <Stack.Screen name="organizations/join" />
        <Stack.Screen name="organizations/[organizationId]/index" />
        <Stack.Screen name="organizations/[organizationId]/details" />
        <Stack.Screen name="organizations/[organizationId]/settings" />
        <Stack.Screen name="organizations/[organizationId]/members" />
        <Stack.Screen name="organizations/[organizationId]/invites" />
        <Stack.Screen name="organizations/[organizationId]/classrooms/new" />
        <Stack.Screen name="organizations/[organizationId]/discussion/index" />
        <Stack.Screen name="organizations/[organizationId]/discussion/new" />
        <Stack.Screen name="organizations/[organizationId]/discussion/photos" />
        <Stack.Screen name="discussion-posts/[postId]/index" />
        <Stack.Screen name="discussion-posts/[postId]/edit" />
        <Stack.Screen name="classrooms/[classroomId]/index" />
        <Stack.Screen name="classrooms/[classroomId]/details" />
        <Stack.Screen name="classrooms/[classroomId]/people" />
        <Stack.Screen name="classrooms/[classroomId]/add-students" />
        <Stack.Screen name="classrooms/[classroomId]/invites" />
        <Stack.Screen name="classrooms/[classroomId]/add-educators" />
        <Stack.Screen name="classrooms/[classroomId]/gardens" />
        <Stack.Screen name="classrooms/[classroomId]/add-gardens" />
        <Stack.Screen name="classrooms/[classroomId]/settings" />
        <Stack.Screen name="classrooms/[classroomId]/activities/index" />
        <Stack.Screen name="classrooms/[classroomId]/activities/new" />
        <Stack.Screen name="activities/[activityId]/index" />
        <Stack.Screen name="activities/[activityId]/edit" />
        <Stack.Screen name="activities/[activityId]/start" />
        <Stack.Screen name="submissions/[submissionId]/index" />
      </Stack.Protected>

      {/* Pages a link from outside the app can open. They're open to everyone because a guard would
          lose the link: each one wraps itself in RequiresSignIn, and the API still checks access. */}
      <Stack.Screen name="beds/qr/[qrIdentifier]" />
      <Stack.Screen name="invites/[token]" />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    // Dragging plantings needs the gesture handler at the root of the app.
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
      {/* After the navigator, so toasts show over every screen and its header. */}
      <ToastHost />
    </GestureHandlerRootView>
  );
}
