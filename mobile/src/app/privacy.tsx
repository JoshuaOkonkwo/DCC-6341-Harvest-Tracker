import { useCameraPermissions } from "expo-camera";
import { useEffect, useState } from "react";
import { AppState, Linking, Platform, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { LinkGroup, LinkRow } from "@/components/ui/link-row";
import { Screen } from "@/components/ui/screen";
import { SectionHeader } from "@/components/ui/section-header";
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
          <SectionHeader title="Your data" />
          <Text style={styles.caption}>
            Harvest Tracker keeps your name, your email address, and the gardens and records you
            add. Photos are only shown to people who can see the garden they belong to.
          </Text>
        </View>
        {Platform.OS === "web" ? null : <CameraAccess />}
        <View style={styles.section}>
          <SectionHeader title="Delete account" />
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
  caption: { color: Palette.secondaryText, fontSize: 13, lineHeight: 18 },
  title: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  body: { color: Palette.forest, fontSize: 14, lineHeight: 21 },
});

// The camera is the only permission the app asks for. Photos are chosen with the phone's own picker,
// which needs none. The status is read again when the person comes back from Settings.
function CameraAccess() {
  const [permission, requestPermission, getPermission] = useCameraPermissions();

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void getPermission();
    });
    return () => subscription.remove();
  }, [getPermission]);

  const status = !permission
    ? undefined
    : permission.granted
      ? "Allowed"
      : permission.status === "undetermined"
        ? "Not asked yet"
        : "Not allowed";

  return (
    <View style={styles.section}>
      <SectionHeader title="Permissions" />
      <Text style={styles.caption}>
        The camera scans garden bed QR codes and takes planting photos. Photos you add are chosen
        with your phone’s own picker, which needs no access.
      </Text>
      <LinkGroup>
        <LinkRow
          label="Camera"
          value={status}
          // The phone asks once; after that, only Settings can change it.
          onPress={() =>
            permission && !permission.granted && permission.canAskAgain
              ? void requestPermission()
              : void Linking.openSettings()
          }
        />
      </LinkGroup>
    </View>
  );
}
