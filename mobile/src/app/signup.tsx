import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { supabase } from "@/lib/supabase";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert, Button, StyleSheet, TextInput } from "react-native";

export default function SignupScreen() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSignup() {
    // The database rejects signups without both names, so catch it here with a clear message.
    if (!firstName.trim() || !lastName.trim()) {
      Alert.alert("Signup failed", "Enter your first and last name.");
      return;
    }

    setLoading(true);

    // A database trigger creates the profile row from this metadata.
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { first_name: firstName.trim(), last_name: lastName.trim() },
      },
    });

    setLoading(false);

    if (error) {
      Alert.alert("Signup failed", error.message);
      return;
    }

    Alert.alert("Account created");

    router.replace("/login");
  }

  return (
    <ThemedView style={styles.container}>
      <ThemedText type="title">First Name</ThemedText>
      <TextInput
        placeholder="First Name"
        value={firstName}
        onChangeText={setFirstName}
      />

      <ThemedText type="title">Last Name</ThemedText>
      <TextInput
        placeholder="Last Name"
        value={lastName}
        onChangeText={setLastName}
      />

      <ThemedText type="title">Email</ThemedText>
      <TextInput
        placeholder="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
      />

      <ThemedText type="title">Password</ThemedText>
      <TextInput
        placeholder="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
      />

      <Button
        title="Create Account"
        onPress={handleSignup}
        disabled={loading}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
});
