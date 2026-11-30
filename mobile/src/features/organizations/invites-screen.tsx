import { useCallback, useState } from "react";
import { StyleSheet, Text } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { OptionPicker } from "@/components/ui/option-picker";
import { Screen } from "@/components/ui/screen";
import { TextField } from "@/components/ui/text-field";
import { Toggle } from "@/components/ui/toggle";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useResource } from "@/hooks/use-resource";

import { createInvite, listInvites, listRoles, revokeInvite } from "./api";
import { formatDate } from "./format";
import { EXPIRY_OPTIONS, parseMaxUses } from "./invite-form";
import { shareInvite } from "./invite-link";
import { InviteRow } from "./invite-row";
import { membershipRolesOf, roleOptions } from "./roles";
import type { InviteExpiry } from "./types";

type CreatedInvite = { token: string; roleName: string; expiresAt: string | null };

export function InvitesScreen({ organizationId }: { organizationId: string }) {
  // Only working invites by default; the switch adds the ones that can no longer be used.
  const [showAll, setShowAll] = useState(false);
  const loadPage = useCallback(
    (cursor?: string) => listInvites(organizationId, { cursor, all: showAll }),
    [organizationId, showAll],
  );
  const loadRoles = useCallback(() => listRoles(organizationId), [organizationId]);
  const invites = usePagedResource(loadPage);
  const roles = useResource(loadRoles);
  const creating = useAction();

  const [roleId, setRoleId] = useState<string>();
  const [expiresIn, setExpiresIn] = useState<InviteExpiry>("7d");
  const [maxUsesText, setMaxUsesText] = useState("");
  const [maxUsesError, setMaxUsesError] = useState<string>();
  const [created, setCreated] = useState<CreatedInvite>();
  const [shareNote, setShareNote] = useState<string>();

  const membershipRoles = membershipRolesOf(roles.data?.items);
  const selectedRole =
    membershipRoles.find((role) => role.id === roleId) ??
    // The middle role (Contributor, or Student in an educational organization) is the usual
    // choice: below managers, and able to do more than view.
    membershipRoles[Math.floor(membershipRoles.length / 2)] ??
    membershipRoles[0];

  async function create() {
    setShareNote(undefined);
    const maxUses = parseMaxUses(maxUsesText);
    if ("error" in maxUses) {
      setMaxUsesError(maxUses.error);
      return;
    }
    setMaxUsesError(undefined);
    if (!selectedRole) return;

    let invite: Awaited<ReturnType<typeof createInvite>> | undefined;
    const worked = await creating.run(async () => {
      invite = await createInvite(organizationId, {
        roleId: selectedRole.id,
        expiresIn,
        ...(maxUses.value === undefined ? {} : { maxUses: maxUses.value }),
      });
    });
    if (worked && invite) {
      setCreated({ token: invite.token, roleName: selectedRole.name, expiresAt: invite.expiresAt });
      invites.reload();
    } else {
      setCreated(undefined);
    }
  }

  // Sharing isn't available everywhere (the web, for one), so the code is always shown to copy too.
  async function share(token: string) {
    setShareNote(undefined);
    try {
      await shareInvite(token);
    } catch {
      setShareNote("Sharing isn't available here. Copy the code above instead.");
    }
  }

  if (invites.error && !invites.items) {
    return (
      <Screen>
        <LoadFailed message={invites.error.message} onRetry={invites.reload} />
      </Screen>
    );
  }

  if (!invites.items || (roles.loading && !roles.data)) {
    return (
      <Screen>
        <LoadingNote label="Loading invites…" />
      </Screen>
    );
  }

  return (
    <Screen refresh={[invites]}>
      {/* A refresh that failed after a change. The invites below are from before it. */}
      {invites.error ? (
        <LoadFailed message={invites.error.message} onRetry={invites.reload} />
      ) : null}

      <Card>
        <Text style={styles.heading}>New invite</Text>
        {roles.error ? (
          <ErrorNote message={`Roles couldn't be loaded. ${roles.error.message}`} />
        ) : (
          <OptionPicker
            label="Role"
            value={selectedRole?.id}
            onChange={setRoleId}
            options={roleOptions(membershipRoles)}
          />
        )}
        <OptionPicker
          label="Expires after"
          value={expiresIn}
          onChange={setExpiresIn}
          options={EXPIRY_OPTIONS}
        />
        <TextField
          label="Uses allowed"
          optional
          helper="Leave empty to let anyone with the code join until it expires."
          keyboardType="number-pad"
          value={maxUsesText}
          onChangeText={setMaxUsesText}
          error={maxUsesError}
        />
        {creating.error ? <ErrorNote message={creating.error} /> : null}
        <Button
          label="Create invite"
          loading={creating.busy}
          disabled={!selectedRole}
          onPress={create}
        />
      </Card>

      {created ? (
        <Card style={styles.created}>
          <Text style={styles.heading}>Invite created</Text>
          <Text selectable style={styles.createdCode}>
            {created.token}
          </Text>
          <Text style={styles.detail}>
            Anyone with this code can join as {created.roleName}
            {created.expiresAt ? ` until ${formatDate(created.expiresAt)}` : ", with no expiry"}.
          </Text>
          <Button label="Share invite" variant="secondary" onPress={() => share(created.token)} />
          {shareNote ? <ErrorNote message={shareNote} /> : null}
        </Card>
      ) : null}

      <Text style={styles.heading}>Invites</Text>
      <Toggle label="Show expired and revoked" value={showAll} onChange={setShowAll} />
      {invites.items.length === 0 ? (
        <Text style={styles.empty}>{showAll ? "No invites yet." : "No working invites."}</Text>
      ) : null}
      {invites.items.map((invite) => (
        <InviteRow
          key={invite.id}
          invite={invite}
          label={invite.roleName}
          revoke={revokeInvite}
          onChanged={invites.reload}
        />
      ))}
      {invites.moreError ? <ErrorNote message={invites.moreError} /> : null}
      {invites.hasMore ? (
        <Button
          label="Show more invites"
          variant="secondary"
          loading={invites.loadingMore}
          onPress={invites.showMore}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  created: { backgroundColor: Palette.selectedGreen },
  createdCode: { color: Palette.forest, fontSize: 24, fontWeight: "700", letterSpacing: 3 },
  detail: { color: Palette.deepGreen, fontSize: 13, lineHeight: 19 },
  empty: { color: Palette.secondaryText, fontSize: 14, textAlign: "center", padding: 16 },
});
