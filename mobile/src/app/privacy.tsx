import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { Screen } from "@/components/ui/screen";
import { Sheet } from "@/components/ui/sheet";
import { TextField } from "@/components/ui/text-field";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";
import { supabase } from "@/lib/supabase";
import { deleteMyAccount } from "@/services/profile";

export default function PrivacyScreen() {
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState("");
  const deleting = useAction();

  function cancel() {
    if (deleting.busy) return;
    setConfirming(false);
    setPassword("");
    deleting.clearError();
  }

  async function deleteAccount() {
    await deleteMyAccount(password);
    // The account is gone on the server, so this only clears the session kept on the phone. The
    // protected root stack then goes to the signed-out screen.
    await supabase.auth.signOut({ scope: "local" });
  }

  return (
    <>
      <Screen>
        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionLabel}>
            Your data
          </Text>
          <Text style={styles.caption}>
            Harvest Tracker keeps your name, your email address, and the gardens and records you
            add. Photos are only shown to people who can see the garden they belong to.
          </Text>
        </View>
        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionLabel}>
            Delete account
          </Text>
          <Text style={styles.caption}>
            Deletes your personal gardens and takes you out of your organizations.
          </Text>
          <Button
            label="Delete account"
            variant="destructive"
            icon="trash-outline"
            onPress={() => setConfirming(true)}
          />
        </View>
      </Screen>

      <Sheet visible={confirming} onClose={cancel}>
        <Text accessibilityRole="header" style={styles.title}>
          Delete your account?
        </Text>
        <Text style={styles.body}>
          Your personal gardens are deleted, with everything in them. You leave every organization
          and class you’re in. What you recorded in organization gardens stays there, under the name
          “Deleted user”. This can’t be undone.
        </Text>
        <TextField
          label="Password"
          helper="Type your password to confirm."
          value={password}
          onChangeText={setPassword}
          autoCapitalize="none"
          autoComplete="current-password"
          autoCorrect={false}
          secureTextEntry
        />
        {deleting.error ? <ErrorNote message={deleting.error} /> : null}
        <Button
          label="Delete account"
          accessibilityLabel="Yes, delete my account"
          variant="destructive"
          loading={deleting.busy}
          disabled={!password}
          onPress={() => void deleting.run(deleteAccount)}
        />
        <Button
          label="Cancel"
          accessibilityLabel="Keep my account"
          variant="secondary"
          disabled={deleting.busy}
          onPress={cancel}
        />
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  sectionLabel: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  caption: { color: Palette.secondaryText, fontSize: 13, lineHeight: 18 },
  title: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  body: { color: Palette.forest, fontSize: 14, lineHeight: 21 },
});
