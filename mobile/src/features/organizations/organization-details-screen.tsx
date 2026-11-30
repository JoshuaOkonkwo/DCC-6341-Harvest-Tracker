import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { ErrorNote } from "@/components/ui/error-note";
import { Fact, FactList } from "@/components/ui/fact-list";
import { LinkGroup, LinkRow } from "@/components/ui/link-row";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";
import { leaveFlash, ORGANIZATIONS_FLASH_KEY } from "@/hooks/use-flash";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useResource } from "@/hooks/use-resource";

import { getOrganization, leaveOrganization } from "./api";
import { formatDate } from "./format";
import { OrganizationThumbnail } from "./organization-art";
import { membersLabel, typeLabel } from "./organization-form";

// The organization's own settings page, opened from the gear (for managers) or the ⓘ (for everyone
// else) on its page: who it is, a Manage list of its members, invites, and settings for the roles
// that can use them, what it is and the person's role in it, and leaving it at the bottom. Anyone can
// leave, after confirming, except the owner, who has to hand the organization on first.
export function OrganizationDetailsScreen({ organizationId }: { organizationId: string }) {
  const router = useRouter();
  const load = useCallback(() => getOrganization(organizationId), [organizationId]);
  const organization = useResource(load);
  useRefreshOnFocus(organization.reload);
  const [confirmingLeave, setConfirmingLeave] = useState(false);
  const leaving = useAction();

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
  const canManageMembers = org.capabilities.includes("manage_members");
  const canChangeSettings = org.capabilities.includes("manage_organization");
  const open = (page: "members" | "invites" | "settings") =>
    router.push(`/organizations/${organizationId}/${page}`);

  async function leave() {
    if (await leaving.run(() => leaveOrganization(organizationId))) {
      leaveFlash(ORGANIZATIONS_FLASH_KEY, `You've left ${org.name}.`);
      // Back past this organization's own pages, which this person can no longer open.
      router.dismissTo("/organizations");
    } else {
      setConfirmingLeave(false);
    }
  }

  return (
    <Screen refresh={[organization]}>
      <View style={styles.identity}>
        <OrganizationThumbnail organization={org} size={56} />
        <View style={styles.identityText}>
          <Text accessibilityRole="header" style={styles.name}>
            {org.name}
          </Text>
          <Text style={styles.context}>{membersLabel(org)}</Text>
        </View>
      </View>

      {canManageMembers || canChangeSettings ? (
        <>
          <Text accessibilityRole="header" style={styles.heading}>
            Manage
          </Text>
          <LinkGroup>
            {canManageMembers ? (
              <LinkRow
                label="Members"
                value={String(org.memberCount)}
                onPress={() => open("members")}
              />
            ) : null}
            {canManageMembers ? <LinkRow label="Invites" onPress={() => open("invites")} /> : null}
            {canChangeSettings ? (
              <LinkRow label="Organization settings" onPress={() => open("settings")} />
            ) : null}
          </LinkGroup>
        </>
      ) : null}

      <Text accessibilityRole="header" style={styles.heading}>
        About
      </Text>
      <Card>
        <FactList>
          <Fact label="Type" value={typeLabel(org.organizationType)} />
          <Fact label="Your role" value={org.isOwner ? `Owner, ${org.role.name}` : org.role.name} />
          <Fact
            label="Member limit"
            value={org.memberLimit === null ? "No limit" : String(org.memberLimit)}
          />
          <Fact label="Created" value={formatDate(org.createdAt)} />
        </FactList>
        {canManageMembers || canChangeSettings ? null : (
          <Text style={styles.note}>
            {"Managers look after this organization's members and settings."}
          </Text>
        )}
      </Card>

      {leaving.error ? <ErrorNote message={leaving.error} /> : null}
      {org.isOwner ? (
        <View style={styles.ownerLeave}>
          <Button label="Leave organization" variant="destructive" disabled onPress={() => {}} />
          <Text style={styles.ownerNote}>
            {
              "An organization always needs an owner. To leave, first open Members and choose Make owner on someone else's row."
            }
          </Text>
        </View>
      ) : confirmingLeave ? (
        <ConfirmPanel
          question={`Leave ${org.name}? You'll lose access to its gardens. Your records stay, and you can come back with an invite.`}
          confirmLabel="Yes, leave"
          confirmAccessibilityLabel={`Yes, leave ${org.name}`}
          cancelAccessibilityLabel={`Cancel leaving ${org.name}`}
          busy={leaving.busy}
          onConfirm={leave}
          onCancel={() => setConfirmingLeave(false)}
        />
      ) : (
        <Button
          label="Leave organization"
          variant="destructive"
          onPress={() => {
            leaving.clearError();
            setConfirmingLeave(true);
          }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  identity: { flexDirection: "row", alignItems: "center", gap: 14, paddingTop: 4 },
  identityText: { flex: 1, gap: 2 },
  name: { color: Palette.forest, fontSize: 20, fontWeight: "600" },
  context: { color: Palette.secondaryText, fontSize: 14 },
  heading: { color: Palette.forest, fontSize: 16, fontWeight: "700", marginTop: 8 },
  note: { color: Palette.secondaryText, fontSize: 13, lineHeight: 19 },
  ownerLeave: { gap: 8 },
  ownerNote: { color: Palette.secondaryText, fontSize: 13, lineHeight: 19, textAlign: "center" },
});
