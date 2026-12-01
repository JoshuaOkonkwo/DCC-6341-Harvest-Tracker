import { Ionicons } from "@react-native-vector-icons/ionicons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useRef, useState, type ComponentProps } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { ErrorNote } from "@/components/ui/error-note";
import { LinkGroup } from "@/components/ui/link-row";
import { PageHeader } from "@/components/ui/page-header";
import { Screen } from "@/components/ui/screen";
import { Sheet } from "@/components/ui/sheet";
import { Palette } from "@/constants/palette";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { getMyProfile, type Profile } from "@/services/profile";

type IconName = ComponentProps<typeof Ionicons>["name"];

function SettingIcon({ name }: { name: IconName }) {
  return (
    <View
      style={styles.settingIcon}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Ionicons name={name} size={18} color={Palette.deepGreen} />
    </View>
  );
}

function AccountRow({
  title,
  description,
  icon,
  onPress = () => Alert.alert(title, "Coming soon."),
}: {
  title: string;
  description: string;
  icon: IconName;
  // Rows without a page yet say so.
  onPress?: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={description}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <SettingIcon name={icon} />
      <View style={styles.identity}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.detail}>{description}</Text>
      </View>
      <Ionicons name="chevron-forward" size={17} color={Palette.subtleIcon} />
    </Pressable>
  );
}

export default function ProfileScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const [profile, setProfile] = useState<Profile>();
  const [profileError, setProfileError] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string>();
  const signOutPending = useRef(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void getMyProfile()
        .then((result) => {
          if (!active) return;
          setProfile(result);
          setProfileError(false);
        })
        .catch(() => {
          if (active) setProfileError(true);
        });
      return () => {
        active = false;
      };
    }, []),
  );

  async function handleSignOut() {
    if (signOutPending.current) return;
    signOutPending.current = true;
    setSigningOut(true);
    setSignOutError(undefined);
    try {
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;
      setConfirmSignOut(false);
      // The protected root stack redirects to the signed-out screen.
    } catch {
      // The confirmation stays open, so the person can try again.
      setSignOutError("You couldn't be signed out. Try again.");
    } finally {
      signOutPending.current = false;
      setSigningOut(false);
    }
  }

  function cancelSignOut() {
    if (signOutPending.current) return;
    setConfirmSignOut(false);
    setSignOutError(undefined);
  }

  const name = profile ? [profile.firstName, profile.lastName].filter(Boolean).join(" ") : "";
  const initials = profile
    ? [profile.firstName, profile.lastName]
        .map((part) => Array.from(part.trim())[0] ?? "")
        .join("")
        .toUpperCase()
    : "";

  return (
    <>
      <Screen header={<PageHeader title="Profile" />}>
        <View style={styles.summary}>
          <View
            style={styles.avatar}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            {initials ? (
              <Text style={styles.initials}>{initials}</Text>
            ) : (
              <Ionicons name="person-outline" size={22} color={Palette.white} />
            )}
          </View>
          <View style={styles.identity}>
            <Text style={styles.name}>{name || "Your account"}</Text>
            <Text style={styles.email}>{session?.user.email}</Text>
            {profileError ? <Text style={styles.detail}>Couldn’t refresh your name.</Text> : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Edit profile"
            hitSlop={8}
            onPress={() => router.push("/edit-profile")}
            style={({ pressed }) => [styles.edit, pressed && styles.pressed]}
          >
            <Text style={styles.editLabel}>Edit</Text>
          </Pressable>
        </View>
        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionLabel}>
            Account
          </Text>
          <LinkGroup>
            <AccountRow
              title="Privacy"
              description="Manage your data and permissions"
              icon="shield-checkmark-outline"
              onPress={() => router.push("/privacy")}
            />
            <AccountRow
              title="Help & support"
              description="FAQs and contact options"
              icon="help-circle-outline"
            />
          </LinkGroup>
        </View>
        <Button
          label="Sign out"
          variant="secondary"
          icon="log-out-outline"
          onPress={() => setConfirmSignOut(true)}
        />
      </Screen>

      <Sheet visible={confirmSignOut} onClose={cancelSignOut}>
        <ConfirmPanel
          question="Sign out? You'll need to sign in again to see your gardens."
          confirmLabel="Sign out"
          confirmAccessibilityLabel="Yes, sign out"
          cancelAccessibilityLabel="Stay signed in"
          busy={signingOut}
          onConfirm={() => void handleSignOut()}
          onCancel={cancelSignOut}
        />
        {signOutError ? <ErrorNote message={signOutError} /> : null}
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  identity: { flex: 1, gap: 3 },
  summary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 16,
    borderRadius: 16,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border,
  },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: Palette.actionGreen,
    alignItems: "center",
    justifyContent: "center",
  },
  initials: { color: Palette.white, fontSize: 16, fontWeight: "700" },
  name: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  email: { color: Palette.secondaryText, fontSize: 13 },
  edit: {
    backgroundColor: Palette.softGreen,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
  editLabel: { fontSize: 13, fontWeight: "600", color: Palette.deepGreen },
  section: { gap: 10 },
  sectionLabel: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  row: {
    flexDirection: "row",
    minHeight: 63,
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  settingIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: Palette.softGreen,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: { color: Palette.forest, fontSize: 14, fontWeight: "500" },
  detail: { color: Palette.secondaryText, fontSize: 12, lineHeight: 16 },
  pressed: { opacity: 0.7 },
});
