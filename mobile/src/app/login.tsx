import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { Screen } from "@/components/ui/screen";
import { TextField, type TextFieldInput } from "@/components/ui/text-field";
import { Palette } from "@/constants/palette";
import { SignInReason } from "@/features/auth/sign-in-reason";
import { supabase } from "@/lib/supabase";
import { validateEmail, validateRequiredPassword } from "@/lib/validation";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const passwordInput = useRef<TextFieldInput>(null);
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
    <Screen centered>
      <View style={styles.page}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.title}>
            Welcome back
          </Text>
          <Text style={styles.intro}>Pick up where you left off. Your quiet moment is ready.</Text>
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
