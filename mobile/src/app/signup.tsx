import FormInput from "@/components/form-input";
import { ThemedButton } from "@/components/themed-button";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Colors, Spacing } from "@/constants/theme";
import { supabase } from "@/lib/supabase";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput } from "react-native";

export default function SignupScreen() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSignup() {
    setLoading(true);

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
    });

    if (error) {
      setLoading(false);
      Alert.alert("Signup failed", error.message);
      return;
    }

    const user = data.user;

    if (user) {
      const { error: profileError } = await supabase.from("profiles").insert({
        id: user.id,
        first_name: firstName,
        last_name: lastName,
      });

      if (profileError) {
        setLoading(false);
        Alert.alert("Profile creation failed", profileError.message);
        return;
      }
    }

    setLoading(false);

    Alert.alert("Account created");

    router.replace("/login");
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
              onChangeText={setFirstName}
            />

            <FormInput
              label="Last name"
              placeholder="Chen"
              value={lastName}
              onChangeText={setLastName}
            />

            <FormInput
              label="Email address"
              placeholder="maya@example.com"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
            />
  

            <FormInput
              label="Password"
              placeholder="••••••••"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={true}
              autoCapitalize="none"
              autoComplete="current-password"
            />
  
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
});

