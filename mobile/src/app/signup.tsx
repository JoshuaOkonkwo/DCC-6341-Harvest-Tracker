import FormInput from "@/components/form-input";
import { ThemedButton } from "@/components/themed-button";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Colors, Radius, Spacing } from "@/constants/theme";
import { supabase } from "@/lib/supabase";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput } from "react-native";
import {
  validateEmail,
  validateNewPassword,
  validateName,
} from "@/lib/validation";
import { initializeMyProfile } from "@/services/profile";

export default function SignupScreen() {
  const router = useRouter();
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
      confirmPassword:
        !confirmPassword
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
          general:
            "Account created, but no session is available. Please log in.",
        }));
        return;
      }

      // Save the profile through Express.
      await initializeMyProfile({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
      });

      // Signup and profile creation succeeded.
      router.replace("/(tabs)");

    } catch {
      setErrors((prev) => ({
        ...prev,
        general:
          "Unable to complete account setup. Please try again.",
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
              Create your garden space
            </ThemedText>
  
            <ThemedText
              type="body"
              color={Colors.textSecondary}
            >
              A gentle place to check in, reset, and build your gardens.
            </ThemedText>
          </ThemedView>
  
          <ThemedView style={styles.form}>
            <FormInput
              label="First name"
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

            <FormInput
              label="Last name"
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

            <FormInput
              label="Email address"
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
  

            <FormInput
              label="Password"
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
              secureTextEntry={true}
              autoCapitalize="none"
              autoComplete="current-password"
            />

            <FormInput
              label="Confirm password"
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
              secureTextEntry={true}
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
              title="Sign Up"
              onPress={handleSignup}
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

