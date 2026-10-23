import FormInput from "@/components/form-input";
import { ThemedButton } from "@/components/themed-button";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Colors, Radius, Spacing } from "@/constants/theme";
import { supabase } from "@/lib/supabase";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert, Button, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput } from "react-native";

import { ApiError } from "@/lib/api";
import { getMyProfile, initializeMyProfile } from "@/services/profile";
import {
  validateEmail,
  validateRequiredPassword,
} from "@/lib/validation";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState({
    email: "",
    password: "",
    general: "",
  });

  async function handleLogin() {
    if (loading) return;

    // Clear old errors.
    setErrors({
      email: "",
      password: "",
      general: "",
    });

    const emailError = validateEmail(email);
    const passwordError = validateRequiredPassword(password);

    if (emailError || passwordError) {
      setErrors({
        email: emailError,
        password: passwordError,
        general: "",
      });
      return;
    }

    setLoading(true);

    try {
      const { data, error } =
        await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

      if (error) {
        setErrors((prev) => ({
          ...prev,
          general: "Invalid email or password.",
        }));
        return;
      }

      try {
        await getMyProfile();
      } catch (profileError) {
        if (
          !(profileError instanceof ApiError) ||
          profileError.status !== 404
        ) {
          throw profileError;
        }

        // Profile missing: recover from incomplete signup.
        const metadata = data.user.user_metadata;

        const firstName = metadata?.first_name;
        const lastName = metadata?.last_name;

        if (
          typeof firstName !== "string" ||
          !firstName.trim() ||
          typeof lastName !== "string" ||
          !lastName.trim()
        ) {
          throw new Error("PROFILE_DETAILS_MISSING");
        }

        await initializeMyProfile({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
        });
      }

      router.replace("/(tabs)");

    } catch (error) {
      console.log("Login failed:", error);

      setErrors((prev) => ({
        ...prev,
        general:
          error instanceof Error
            ? error.message
            : "Unable to finish logging in. Please try again.",
      }));
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <ThemedView style={styles.header}>
          <ThemedText type="onboarding">
            Welcome back
          </ThemedText>

          <ThemedText
            type="body"
            color={Colors.textSecondary}
          >
            Pick up where you left off. Your quiet moment is ready.
          </ThemedText>
        </ThemedView>

        <ThemedView style={styles.form}>
          <FormInput
            label="Email address"
            placeholder="maya@example.com"
            value={email}
            onChangeText={(value) => {
              setEmail(value);

              setErrors((prev) => ({
                ...prev,
                email: "",
                general: "",
              }));
            }}
            error={errors.email}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
          />

          <FormInput
            label="Password"
            placeholder="••••••••"
            value={password}
            onChangeText={(value) => {
              setPassword(value);

              setErrors((prev) => ({
                ...prev,
                password: "",
                general: "",
              }));
            }}
            error={errors.password}
            secureTextEntry={true}
            showPasswordToggle
            autoCapitalize="none"
            autoComplete="current-password"
          />

          {errors.general ? (
            <ThemedView 
              style={styles.errorContainer}
              >

                <ThemedText
                  type="body"
                  color={Colors.error}
                  accessibilityRole="alert"
                  >
                    {errors.general}
                  </ThemedText>
              </ThemedView>
          ) : null}

          <ThemedButton
            title="Log In"
            onPress={handleLogin}
            loading={loading}
            style={styles.submitButton}
          />
        </ThemedView>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },

  content: {
    flexGrow: 1,
    justifyContent: "center",
    padding: Spacing.xl,
    gap: Spacing.xxl,
  },

  header: {
    gap: Spacing.sm,
  },

  form: {
    gap: Spacing.lg,
  },

  submitButton: {
    marginTop: Spacing.sm,
  },

  errorContainer: {
    backgroundColor: Colors.errorSurface,
    borderColor: Colors.errorBorder,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
  },
});
