import { useRouter } from "expo-router";
import { useCallback } from "react";
import { StyleSheet, Text, View } from "react-native";

import { LinkCard } from "@/components/ui/link-card";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Pill } from "@/components/ui/pill";
import { Screen } from "@/components/ui/screen";
import { Palette } from "@/constants/palette";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useResource } from "@/hooks/use-resource";

import { getOrganization } from "./api";
import { membersLabel, typeLabel } from "./organization-form";

// One organization: what it is, the person's role in it, and, for those who manage it, the way to
// its members, invites, and settings. Those links are left out for people whose role doesn't have
// manage_members. The API refuses them anyway.
export function OrganizationScreen({ organizationId }: { organizationId: string }) {
  const router = useRouter();
  const load = useCallback(() => getOrganization(organizationId), [organizationId]);
  const organization = useResource(load);
  useRefreshOnFocus(organization.reload);

  if (organization.error && !organization.data) {
    return (
      <Screen>
        <LoadFailed message={organization.error.message} onRetry={organization.reload} />
      </Screen>
    );
  }

  if (!organization.data) {
    return (
      <Screen>
        <LoadingNote label="Loading organization…" />
      </Screen>
    );
  }

  const org = organization.data;
  const canManage = org.capabilities.includes("manage_members");

  return (
    <Screen>
      {/* A refresh that failed. What's below is from before it. */}
      {organization.error ? (
        <LoadFailed message={organization.error.message} onRetry={organization.reload} />
      ) : null}

      {/* Community card from ui-spec.md, section 4. */}
      <View style={styles.community}>
        <Text style={styles.eyebrow}>{`${typeLabel(org.organizationType)} organization`}</Text>
        <Text accessibilityRole="header" style={styles.name}>
          {org.name}
        </Text>
        <Text style={styles.context}>{membersLabel(org)}</Text>
        {org.description ? <Text style={styles.description}>{org.description}</Text> : null}
        <Pill label={`You: ${org.role.name}`} />
      </View>

      {canManage ? (
        <>
          <Text accessibilityRole="header" style={styles.heading}>
            Manage
          </Text>
          <LinkCard
            label="Open members"
            onPress={() => router.push(`/organizations/${organizationId}/members`)}
          >
            <Text style={styles.linkTitle}>Members</Text>
            <Text style={styles.linkText}>See who belongs, change roles, and remove members.</Text>
          </LinkCard>
          <LinkCard
            label="Open invites"
            onPress={() => router.push(`/organizations/${organizationId}/invites`)}
          >
            <Text style={styles.linkTitle}>Invites</Text>
            <Text style={styles.linkText}>Create and revoke join codes and links.</Text>
          </LinkCard>
          <LinkCard
            label="Open settings"
            onPress={() => router.push(`/organizations/${organizationId}/settings`)}
          >
            <Text style={styles.linkTitle}>Settings</Text>
            <Text style={styles.linkText}>Name, type, member limit, and visibility.</Text>
          </LinkCard>
        </>
      ) : (
        <Text style={styles.note}>
          Managers look after this organization&apos;s members and settings.
        </Text>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  community: {
    backgroundColor: Palette.deepGreen,
    borderRadius: 16,
    padding: 16,
    gap: 6,
  },
  eyebrow: {
    color: Palette.greenHighlight,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  name: { color: Palette.white, fontSize: 20, fontWeight: "700" },
  context: { color: Palette.softGreen, fontSize: 12 },
  description: { color: Palette.softGreen, fontSize: 14, lineHeight: 21 },
  heading: { color: Palette.forest, fontSize: 16, fontWeight: "700", marginTop: 8 },
  linkTitle: { color: Palette.forest, fontSize: 14, fontWeight: "500" },
  linkText: { color: Palette.secondaryText, fontSize: 12, lineHeight: 17 },
  note: { color: Palette.secondaryText, fontSize: 14, textAlign: "center", padding: 16 },
});
