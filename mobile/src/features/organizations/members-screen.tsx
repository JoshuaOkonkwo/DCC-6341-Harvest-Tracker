import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { OptionPicker } from "@/components/ui/option-picker";
import { Screen } from "@/components/ui/screen";
import { useRefreshOnPull } from "@/components/ui/pull-to-refresh";
import { Palette } from "@/constants/palette";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useResource } from "@/hooks/use-resource";

import { getOrganization, listMembers, listRoles } from "./api";
import { MemberRow } from "./member-row";
import { membershipRolesOf } from "./roles";

type MemberView = "active" | "removed";

export function MembersScreen({ organizationId }: { organizationId: string }) {
  const router = useRouter();
  const [view, setView] = useState<MemberView>("active");

  return (
    // The list loads in MemberList, which joins the pull with useRefreshOnPull.
    <Screen refresh={[]}>
      <Button
        label="Invite people"
        icon="person-add-outline"
        onPress={() => router.push(`/organizations/${organizationId}/invites`)}
      />
      <OptionPicker
        label="Show"
        value={view}
        onChange={setView}
        options={[
          { value: "active", label: "Members" },
          { value: "removed", label: "Removed" },
        ]}
      />
      {/* Keyed by view, so switching starts a fresh list instead of briefly showing the other one. */}
      <MemberList key={view} organizationId={organizationId} view={view} />
    </Screen>
  );
}

function MemberList({ organizationId, view }: { organizationId: string; view: MemberView }) {
  const status = view === "removed" ? "removed" : undefined;
  const loadPage = useCallback(
    (cursor?: string) => listMembers(organizationId, { cursor, status }),
    [organizationId, status],
  );
  const loadRoles = useCallback(() => listRoles(organizationId), [organizationId]);
  const loadOrganization = useCallback(() => getOrganization(organizationId), [organizationId]);
  const members = usePagedResource(loadPage);
  const roles = useResource(loadRoles);
  const organization = useResource(loadOrganization);
  useRefreshOnPull(members);
  const isOwner = organization.data?.isOwner === true;

  if (members.error && !members.items) {
    return <LoadFailed message={members.error.message} onRetry={members.reload} />;
  }
  if (!members.items) return <LoadingNote label="Loading members…" />;

  return (
    <View style={styles.stack}>
      {/* A refresh that failed after a change. The rows below are from before it. */}
      {members.error ? (
        <LoadFailed message={members.error.message} onRetry={members.reload} />
      ) : null}
      {members.items.length === 0 ? (
        <Text style={styles.empty}>
          {view === "removed" ? "No one has been removed." : "There are no members yet."}
        </Text>
      ) : null}
      {roles.error ? (
        <ErrorNote message={`Roles couldn't be loaded. ${roles.error.message}`} />
      ) : null}
      {members.items.map((member) => (
        <MemberRow
          key={member.membershipId}
          member={member}
          roles={membershipRolesOf(roles.data?.items)}
          rolesReady={Boolean(roles.data)}
          removed={view === "removed"}
          ownedOrganizationId={isOwner ? organizationId : undefined}
          onChanged={() => {
            members.reload();
            organization.reload();
          }}
        />
      ))}
      {members.moreError ? <ErrorNote message={members.moreError} /> : null}
      {members.hasMore ? (
        <Button
          label="Show more members"
          variant="secondary"
          loading={members.loadingMore}
          onPress={members.showMore}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  empty: { color: Palette.secondaryText, fontSize: 14, textAlign: "center", padding: 16 },
});
