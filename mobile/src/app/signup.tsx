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
import { validateEmail, validateName, validateNewPassword } from "@/lib/validation";

export default function SignupScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [errors, setErrors] = useState({
    firstName: "",
    lastName: "",
    email: "",
    password: "",
    confirmPassword: "",
    general: "",
  });

  const [loading, setLoading] = useState(false);

  async function handleSignup() {
    if (loading) return;

    const newErrors = {
      firstName: validateName(firstName, "First name"),
      lastName: validateName(lastName, "Last name"),
      email: validateEmail(email),
      password: validateNewPassword(password),
      confirmPassword: !confirmPassword
        ? "Please confirm your password."
        : confirmPassword !== password
          ? "Passwords do not match."
          : "",
      general: "",
    };

    setErrors(newErrors);

    // Don't submit if any field has an error.
    if (Object.values(newErrors).some(Boolean)) {
      return;
    }

    setLoading(true);

    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            first_name: firstName.trim(),
            last_name: lastName.trim(),
          },
        },
      });

      if (error) {
        setErrors((prev) => ({
          ...prev,
          general: error.message,
        }));
        return;
      }

      if (!data.session) {
        setErrors((prev) => ({
          ...prev,
          general: "Account created, but no session is available. Please log in.",
        }));
        return;
      }
    } catch {
      setErrors((prev) => ({
        ...prev,
        general: "Unable to complete account setup. Please try again.",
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
          <ThemedText type="onboarding">Create your garden space</ThemedText>

          <ThemedText type="body" color={Palette.secondaryText}>
            A gentle place to check in, reset, and build your gardens.
          </ThemedText>
        </View>

        <SignInReason lead="Create an account" />

        <View style={styles.form}>
          <TextField
            label="First name"
            size="account"
            placeholder="Maya"
            value={firstName}
            onChangeText={(value) => {
              setFirstName(value);
              setErrors((prev) => ({
                ...prev,
                firstName: "",
              }));
            }}
            error={errors.firstName}
          />

          <TextField
            label="Last name"
            size="account"
            placeholder="Chen"
            value={lastName}
            onChangeText={(value) => {
              setLastName(value);
              setErrors((prev) => ({
                ...prev,
                lastName: "",
              }));
            }}
            error={errors.lastName}
          />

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
              }));
            }}
            error={errors.password}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
          />

          <TextField
            label="Confirm password"
            size="account"
            placeholder="••••••••"
            value={confirmPassword}
            onChangeText={(value) => {
              setConfirmPassword(value);
              setErrors((prev) => ({
                ...prev,
                confirmPassword: "",
              }));
            }}
            error={errors.confirmPassword}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
          />

          {errors.general ? <ErrorNote message={errors.general} /> : null}

          <View style={styles.submit}>
            <Button label="Sign Up" onPress={handleSignup} />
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
