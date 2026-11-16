import { useCallback, useState } from "react";
import { StyleSheet, Text } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { OptionPicker } from "@/components/ui/option-picker";
import { Screen } from "@/components/ui/screen";
import { Palette } from "@/constants/palette";
import { listMembers, listRoles } from "@/features/organizations/api";
import { fullName } from "@/features/organizations/format";
import { accessLevelsOf, roleOptions } from "@/features/organizations/roles";
import { useAction } from "@/hooks/use-action";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useResource } from "@/hooks/use-resource";

import { listGardenOverrides, listGardenRoleAccess, setGardenOverride } from "./api";
import { OverrideRow } from "./override-row";
import { RoleAccessRow } from "./role-access-row";

const NO_ACCESS = "none";

type GardenAccessScreenProps = {
  gardenId: string;
  // The organization that owns the garden, for its members and the access levels to choose from.
  organizationId: string;
};

export function GardenAccessScreen({ gardenId, organizationId }: GardenAccessScreenProps) {
  const loadOverrides = useCallback(() => listGardenOverrides(gardenId), [gardenId]);
  const loadMembers = useCallback(
    (cursor?: string) => listMembers(organizationId, { cursor }),
    [organizationId],
  );
  const loadRoles = useCallback(() => listRoles(organizationId), [organizationId]);
  const loadRoleAccess = useCallback(() => listGardenRoleAccess(gardenId), [gardenId]);
  const overrides = useResource(loadOverrides);
  const roleAccess = useResource(loadRoleAccess);
  const members = usePagedResource(loadMembers);
  const roles = useResource(loadRoles);
  const saving = useAction();

  const [membershipId, setMembershipId] = useState<string>();
  // An access level's id, or "none" for no access.
  const [roleId, setRoleId] = useState<string>();

  // Only people below the signed-in person can be given different access.
  const activeMembers = (members.items ?? []).filter(
    (member) => member.status === "active" && member.canChange,
  );
  const accessLevels = accessLevelsOf(roles.data?.items);
  const current = overrides.data?.items ?? [];

  // A member who already has an override starts from the access level they have now. Anyone else
  // starts with nothing chosen, instead of inheriting the previous member's choice.
  function chooseMember(id: string) {
    setMembershipId(id);
    const existing = current.find((override) => override.membershipId === id);
    setRoleId(existing ? (existing.roleId ?? NO_ACCESS) : undefined);
  }

  function clearChoice() {
    setMembershipId(undefined);
    setRoleId(undefined);
    saving.clearError();
  }

  async function save() {
    if (!membershipId || !roleId) return;
    const level = roleId === NO_ACCESS ? null : roleId;
    if (await saving.run(() => setGardenOverride(gardenId, membershipId, level))) {
      clearChoice();
      overrides.reload();
    }
  }

  if (overrides.error && !overrides.data) {
    return (
      <Screen>
        <LoadFailed message={overrides.error.message} onRetry={overrides.reload} />
      </Screen>
    );
  }

  // The member list is only needed for the form. If it can't be loaded (it needs a different
  // capability than this screen does), the screen still shows who has different access.
  const waitingForMembers = members.items === undefined && !members.error;
  if (!overrides.data || waitingForMembers || (roles.loading && !roles.data)) {
    return (
      <Screen>
        <LoadingNote label="Loading garden access…" />
      </Screen>
    );
  }

  return (
    <Screen>
      {/* A refresh that failed after a change. The list below is from before it. */}
      {overrides.error ? (
        <LoadFailed message={overrides.error.message} onRetry={overrides.reload} />
      ) : null}

      <Text style={styles.intro}>
        {
          "Everyone gets their role's access on this garden unless you change it here. A person's own access always comes first."
        }
      </Text>

      <Text style={styles.heading}>Default access by role</Text>
      <Text style={styles.explain}>
        {
          "What everyone with the role gets here, including people who join later, unless they have their own access."
        }
      </Text>
      {roleAccess.error ? (
        <LoadFailed message={roleAccess.error.message} onRetry={roleAccess.reload} />
      ) : null}
      {(roleAccess.data?.items ?? []).map((access) => (
        <RoleAccessRow
          key={access.roleId}
          gardenId={gardenId}
          access={access}
          accessLevels={accessLevels}
          onChanged={roleAccess.reload}
        />
      ))}

      <Text style={styles.heading}>People with their own access</Text>
      {current.length === 0 ? (
        <Text style={styles.empty}>No one has their own access here yet.</Text>
      ) : null}
      {current.map((override) => (
        <OverrideRow
          key={override.membershipId}
          gardenId={gardenId}
          override={override}
          onChanged={overrides.reload}
        />
      ))}

      <Card testID="own-access-form">
        <Text style={styles.heading}>Give someone their own access</Text>
        {members.error ? (
          <ErrorNote message={`Members couldn't be loaded. ${members.error.message}`} />
        ) : null}
        {roles.error ? (
          <ErrorNote message={`Access levels couldn't be loaded. ${roles.error.message}`} />
        ) : null}
        <OptionPicker
          label="Member"
          value={membershipId}
          onChange={chooseMember}
          options={activeMembers.map((member) => ({
            value: member.membershipId,
            label: fullName(member),
          }))}
        />
        {members.hasMore ? (
          <Button
            label="Show more members"
            variant="secondary"
            loading={members.loadingMore}
            onPress={members.showMore}
          />
        ) : null}
        <OptionPicker
          label="Access level"
          value={roleId}
          onChange={setRoleId}
          options={[
            ...roleOptions(accessLevels),
            {
              value: NO_ACCESS,
              label: "No access",
              description: "They can't see this garden at all.",
            },
          ]}
        />
        {saving.error ? <ErrorNote message={saving.error} /> : null}
        <Button
          label="Save access"
          loading={saving.busy}
          disabled={!membershipId || !roleId}
          onPress={save}
        />
        {membershipId ? (
          <Button label="Clear" variant="secondary" disabled={saving.busy} onPress={clearChoice} />
        ) : null}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
  heading: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  explain: { color: Palette.secondaryText, fontSize: 13, lineHeight: 19 },
  empty: { color: Palette.secondaryText, fontSize: 14, padding: 4 },
});
