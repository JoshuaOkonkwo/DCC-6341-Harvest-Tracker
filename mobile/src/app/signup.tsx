import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { Screen } from "@/components/ui/screen";
import { TextField, type TextFieldInput } from "@/components/ui/text-field";
import { Palette } from "@/constants/palette";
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
  const lastNameInput = useRef<TextFieldInput>(null);
  const emailInput = useRef<TextFieldInput>(null);
  const passwordInput = useRef<TextFieldInput>(null);
  const confirmPasswordInput = useRef<TextFieldInput>(null);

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
    <Screen centered>
      <View style={styles.page}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.title}>
            Create your garden space
          </Text>
          <Text style={styles.intro}>
            A gentle place to check in, reset, and build your gardens.
          </Text>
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
            onNext={() => lastNameInput.current?.focus()}
          />

          <TextField
            ref={lastNameInput}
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
            onNext={() => emailInput.current?.focus()}
          />

          <TextField
            ref={emailInput}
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
            onNext={() => passwordInput.current?.focus()}
          />

          <TextField
            ref={passwordInput}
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
            onNext={() => confirmPasswordInput.current?.focus()}
          />

          <TextField
            ref={confirmPasswordInput}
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
      </View>
    </Screen>
  );
}

// Sizes from ui-spec.md, section 2: the onboarding title and body text.
const styles = StyleSheet.create({
  page: { gap: 32 },
  header: { gap: 8 },
  title: { color: Palette.forest, fontSize: 32, lineHeight: 36.5, fontWeight: "700" },
  intro: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
  form: { gap: 16 },
  submit: { marginTop: 8 },
});
