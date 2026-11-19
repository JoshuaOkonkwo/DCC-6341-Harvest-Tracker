import { useEffect, useRef, useState } from "react";
import { Text } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { FormSection } from "@/components/ui/form-section";
import { Screen } from "@/components/ui/screen";
import { TextField } from "@/components/ui/text-field";
import { Palette } from "@/constants/palette";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { validateEmail, validateName, validateNewPassword } from "@/lib/validation";
import { getMyProfile, updateMyProfile, type Profile } from "@/services/profile";

type Section = "name" | "email" | "password";
type Result = { section: Section; error?: string; message?: string };

export default function EditProfileScreen() {
  const { session } = useAuth();
  const currentEmail = session?.user.email ?? "";
  const [profile, setProfile] = useState<Profile>();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [emailInput, setEmailInput] = useState<string>();
  const email = emailInput ?? currentEmail;
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saving, setSaving] = useState<Section>();
  const [result, setResult] = useState<Result>();
  const pending = useRef(false);

  useEffect(() => {
    let active = true;
    void getMyProfile()
      .then((data) => {
        if (!active) return;
        setProfile(data);
        setFirstName(data.firstName);
        setLastName(data.lastName);
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, [loadAttempt]);

  async function save(section: Section, validation: string, submit: () => Promise<string>) {
    if (pending.current) return;
    if (validation) {
      setResult({ section, error: validation });
      return;
    }

    pending.current = true;
    setSaving(section);
    setResult(undefined);
    try {
      setResult({ section, message: await submit() });
    } catch (error) {
      setResult({
        section,
        error: error instanceof Error ? error.message : "Unable to save. Please try again.",
      });
    } finally {
      pending.current = false;
      setSaving(undefined);
    }
  }

  function feedback(section: Section) {
    if (result?.section !== section) return null;
    if (result.error) return <ErrorNote message={result.error} />;
    return (
      <Text accessibilityLiveRegion="polite" style={{ color: Palette.deepGreen }}>
        {result.message}
      </Text>
    );
  }

  return (
    <Screen>
      <FormSection title="Name">
        {profile ? (
          <>
            <TextField
              label="First name"
              value={firstName}
              onChangeText={setFirstName}
              autoCapitalize="words"
            />
            <TextField
              label="Last name"
              value={lastName}
              onChangeText={setLastName}
              autoCapitalize="words"
            />
            {feedback("name")}
            <Button
              label="Save name"
              loading={saving === "name"}
              disabled={
                !!saving ||
                (firstName.trim() === profile.firstName && lastName.trim() === profile.lastName)
              }
              onPress={() =>
                void save(
                  "name",
                  validateName(firstName, "First name") || validateName(lastName, "Last name"),
                  async () => {
                    const updated = await updateMyProfile({
                      firstName: firstName.trim(),
                      lastName: lastName.trim(),
                    });
                    setProfile(updated);
                    return "Name updated.";
                  },
                )
              }
            />
          </>
        ) : loadError ? (
          <>
            <ErrorNote message="Unable to load your name." />
            <Button
              label="Try again"
              variant="secondary"
              onPress={() => {
                setLoadError(false);
                setLoadAttempt((attempt) => attempt + 1);
              }}
            />
          </>
        ) : (
          <Text style={{ color: Palette.secondaryText }}>Loading name…</Text>
        )}
      </FormSection>
      <FormSection
        title="Email"
        description="Check your inbox for confirmation when you change your email address."
      >
        <TextField
          label="Email address"
          value={email}
          onChangeText={setEmailInput}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
        />
        {feedback("email")}
        <Button
          label="Change email"
          loading={saving === "email"}
          disabled={!!saving || email.trim() === currentEmail}
          onPress={() =>
            void save("email", validateEmail(email), async () => {
              const { data, error } = await supabase.auth.updateUser({ email: email.trim() });
              if (error) throw error;
              setEmailInput((input) => (input === email ? undefined : input));
              return data.user?.email === email.trim()
                ? "Email updated."
                : "Check your inboxes for the confirmation links to finish changing your email.";
            })
          }
        />
      </FormSection>
      <FormSection title="Password">
        <TextField
          label="New password"
          value={password}
          onChangeText={setPassword}
          autoComplete="new-password"
          autoCapitalize="none"
          secureTextEntry
        />
        <TextField
          label="Confirm new password"
          value={confirmation}
          onChangeText={setConfirmation}
          autoComplete="new-password"
          autoCapitalize="none"
          secureTextEntry
        />
        {feedback("password")}
        <Button
          label="Change password"
          loading={saving === "password"}
          disabled={!!saving || !password || !confirmation}
          onPress={() =>
            void save(
              "password",
              validateNewPassword(password) ||
                (password !== confirmation ? "Passwords must match." : ""),
              async () => {
                const { error } = await supabase.auth.updateUser({ password });
                if (error) throw error;
                setPassword((value) => (value === password ? "" : value));
                setConfirmation((value) => (value === confirmation ? "" : value));
                return "Password updated.";
              },
            )
          }
        />
      </FormSection>
    </Screen>
  );
}
