import { Ionicons } from "@react-native-vector-icons/ionicons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useRef, useState, type ComponentProps } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui/button";
import { LinkGroup } from "@/components/ui/link-row";
import { Sheet } from "@/components/ui/sheet";
import { Toggle } from "@/components/ui/toggle";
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
}: {
  title: string;
  description: string;
  icon: IconName;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={description}
      onPress={() => Alert.alert(title, "Coming soon.")}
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
  const insets = useSafeAreaInsets();
  const [profile, setProfile] = useState<Profile>();
  const [profileError, setProfileError] = useState(false);
  const [reminders, setReminders] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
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
    try {
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;
      setConfirmSignOut(false);
      // The protected root stack redirects to the signed-out screen.
    } catch {
      setConfirmSignOut(false);
      Alert.alert("Sign out failed", "Unable to sign out. Please try again.");
    } finally {
      signOutPending.current = false;
      setSigningOut(false);
    }
  }

  function cancelSignOut() {
    if (!signOutPending.current) setConfirmSignOut(false);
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
      <ScrollView
        style={styles.page}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 16 }]}
        contentInsetAdjustmentBehavior="never"
      >
        <View style={styles.heading}>
          <View style={styles.headingIcon}>
            <Ionicons name="person-outline" size={22} color={Palette.deepGreen} />
          </View>
          <View style={styles.identity}>
            <Text accessibilityRole="header" style={styles.title}>
              Profile
            </Text>
            <Text style={styles.subtitle}>Your account and app preferences</Text>
          </View>
        </View>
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
            <Text style={styles.subtitle}>{session?.user.email}</Text>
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
            Preferences
          </Text>
          <LinkGroup>
            <View style={styles.row}>
              <SettingIcon name="notifications-outline" />
              <View style={styles.identity}>
                <Toggle
                  label="Reminders"
                  description="Daily check-in at 8:00 AM"
                  value={reminders}
                  onChange={setReminders}
                />
              </View>
            </View>
          </LinkGroup>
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
            />
            <AccountRow
              title="Help & support"
              description="FAQs and contact options"
              icon="help-circle-outline"
            />
          </LinkGroup>
        </View>
        <Button label="Sign out" variant="secondary" onPress={() => setConfirmSignOut(true)} />
      </ScrollView>

      <Sheet visible={confirmSignOut} onClose={cancelSignOut} style={styles.dialog}>
        <Text accessibilityRole="header" style={styles.dialogTitle}>
          Are you sure you want to sign out?
        </Text>
        <Text style={styles.dialogDetail}>
          You’ll need to log in again to access your gardens and account.
        </Text>
        <View style={styles.dialogActions}>
          <Pressable
            accessibilityRole="button"
            disabled={signingOut}
            onPress={cancelSignOut}
            style={({ pressed }) => [styles.dialogButton, styles.cancel, pressed && styles.pressed]}
          >
            <Text style={styles.cancelLabel}>Cancel</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ busy: signingOut, disabled: signingOut }}
            disabled={signingOut}
            onPress={handleSignOut}
            style={({ pressed }) => [
              styles.dialogButton,
              styles.confirm,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.confirmLabel}>{signingOut ? "Signing out…" : "Sign Out"}</Text>
          </Pressable>
        </View>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Palette.pageBackground },
  content: {
    width: "100%",
    maxWidth: 800,
    alignSelf: "center",
    paddingHorizontal: 24,
    paddingBottom: 24,
    gap: 18,
  },
  heading: { flexDirection: "row", alignItems: "center", gap: 12 },
  headingIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Palette.selectedGreen,
  },
  identity: { flex: 1, gap: 3 },
  title: { fontSize: 22, fontWeight: "500", color: Palette.forest },
  subtitle: { fontSize: 12, color: Palette.secondaryText },
  summary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 16,
    borderRadius: 16,
    backgroundColor: Palette.white,
    boxShadow: "0 8px 20px #173B2A10",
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
  edit: {
    backgroundColor: Palette.softGreen,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
  },
  editLabel: { fontSize: 11, fontWeight: "700", color: Palette.deepGreen },
  section: { gap: 10 },
  sectionLabel: {
    color: Palette.actionGreen,
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
  },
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
  detail: { color: Palette.secondaryText, fontSize: 11, lineHeight: 15 },
  pressed: { opacity: 0.7 },
  dialog: {
    width: "100%",
    maxWidth: 342,
    padding: 23,
    borderWidth: 1,
    borderColor: Palette.border,
  },
  dialogTitle: {
    color: Palette.forest,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "700",
    textAlign: "center",
    alignSelf: "center",
    maxWidth: 240,
  },
  dialogDetail: { color: Palette.secondaryText, fontSize: 14, lineHeight: 20, textAlign: "center" },
  dialogActions: { flexDirection: "row", gap: 12, marginTop: 12 },
  dialogButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  cancel: { backgroundColor: Palette.softGreen, borderWidth: 1, borderColor: Palette.border },
  cancelLabel: { color: Palette.deepGreen, fontSize: 14, fontWeight: "600" },
  confirm: { backgroundColor: "#C63838" },
  confirmLabel: { color: Palette.white, fontSize: 14, fontWeight: "700" },
});
