import { useRouter } from "expo-router";
import { useCallback } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Card } from "@/components/ui/card";
import { LinkGroup, LinkRow } from "@/components/ui/link-row";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { Palette } from "@/constants/palette";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useResource } from "@/hooks/use-resource";

import { getOrganization } from "./api";
import { formatDate } from "./format";
import { OrganizationThumbnail } from "./organization-art";
import { membersLabel, typeLabel } from "./organization-form";

// Everything about an organization that isn't its gardens. Everyone sees what it is and their own
// role in it. Roles with manage_members also get its members, invites, and settings; the API refuses
// those to everyone else anyway. Leaving the organization will go at the bottom (Story 3).
export function OrganizationDetailsScreen({ organizationId }: { organizationId: string }) {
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
  const open = (page: "members" | "invites" | "settings") =>
    router.push(`/organizations/${organizationId}/${page}`);

  return (
    <Screen>
      <Card>
        <View style={styles.identity}>
          <OrganizationThumbnail name={org.name} size={52} />
          <View style={styles.identityText}>
            <Text accessibilityRole="header" style={styles.name}>
              {org.name}
            </Text>
            <Text style={styles.context}>{membersLabel(org)}</Text>
          </View>
        </View>
        <View style={styles.facts}>
          <Fact label="Type" value={typeLabel(org.organizationType)} />
          <Fact label="Your role" value={org.role.name} />
          <Fact
            label="Member limit"
            value={org.memberLimit === null ? "No limit" : String(org.memberLimit)}
          />
          <Fact label="Created" value={formatDate(org.createdAt)} />
        </View>
      </Card>

      {canManage ? (
        <>
          <Text accessibilityRole="header" style={styles.heading}>
            Manage
          </Text>
          <LinkGroup>
            <LinkRow
              label="Members"
              value={String(org.memberCount)}
              onPress={() => open("members")}
            />
            <LinkRow label="Invites" onPress={() => open("invites")} />
            <LinkRow label="Organization settings" onPress={() => open("settings")} />
          </LinkGroup>
        </>
      ) : (
        <Text style={styles.note}>
          {"Managers look after this organization's members and settings."}
        </Text>
      )}
    </Screen>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  identity: { flexDirection: "row", alignItems: "center", gap: 12 },
  identityText: { flex: 1, gap: 2 },
  name: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  context: { color: Palette.secondaryText, fontSize: 12 },
  facts: {
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.border,
    paddingTop: 12,
  },
  fact: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  factLabel: { color: Palette.secondaryText, fontSize: 14 },
  factValue: {
    flexShrink: 1,
    color: Palette.forest,
    fontSize: 14,
    fontWeight: "500",
    textAlign: "right",
  },
  heading: { color: Palette.forest, fontSize: 16, fontWeight: "700", marginTop: 8 },
  note: { color: Palette.secondaryText, fontSize: 14, textAlign: "center", padding: 16 },
});
