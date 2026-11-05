import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { TextField } from "@/components/ui/text-field";
import { Palette } from "@/constants/palette";
import { Spacing } from "@/constants/theme";
import { SignInReason } from "@/features/auth/sign-in-reason";
import { supabase } from "@/lib/supabase";
import { validateEmail, validateRequiredPassword } from "@/lib/validation";

export default function LoginPage() {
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
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        setErrors((prev) => ({
          ...prev,
          general: "Invalid email or password.",
        }));
      }
    } catch (error) {
      setErrors((prev) => ({
        ...prev,
        general:
          error instanceof Error ? error.message : "Unable to finish logging in. Please try again.",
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
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <ThemedText type="onboarding">Welcome back</ThemedText>

          <ThemedText type="body" color={Palette.secondaryText}>
            Pick up where you left off. Your quiet moment is ready.
          </ThemedText>
        </View>

        <SignInReason lead="Log in" />

        <View style={styles.form}>
          <TextField
            label="Email address"
            size="account"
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

          <TextField
            label="Password"
            size="account"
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
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
          />

          {errors.general ? <ErrorNote message={errors.general} /> : null}

          <View style={styles.submit}>
            <Button label="Log In" onPress={handleLogin} loading={loading} />
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Palette.pageBackground,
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

  submit: {
    marginTop: Spacing.sm,
  },
});
