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
import { formatDate } from "@/features/organizations/format";
import { EXPIRY_OPTIONS, parseMaxUses } from "@/features/organizations/invite-form";
import { shareInvite } from "@/features/organizations/invite-link";
import { InviteRow } from "@/features/organizations/invite-row";
import type { InviteExpiry } from "@/features/organizations/types";
import { useAction } from "@/hooks/use-action";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useResource } from "@/hooks/use-resource";

import {
  createClassroomInvite,
  getClassroom,
  listClassroomInvites,
  revokeClassroomInvite,
} from "./api";
import type { ClassroomInvite } from "./types";

// Codes that let members of the organization join this class as students, laid out like the
// organization's Invites page. Only the class's educators and Managers get here; the API checks too.
export function ClassroomInvitesScreen({ classroomId }: { classroomId: string }) {
  const loadClassroom = useCallback(() => getClassroom(classroomId), [classroomId]);
  // Only working codes by default; the switch adds the ones that can no longer be used.
  const [showAll, setShowAll] = useState(false);
  const loadPage = useCallback(
    (cursor?: string) => listClassroomInvites(classroomId, { cursor, all: showAll }),
    [classroomId, showAll],
  );
  const classroom = useResource(loadClassroom);
  const invites = usePagedResource(loadPage);
  const creating = useAction();

  const [expiresIn, setExpiresIn] = useState<InviteExpiry>("7d");
  const [maxUsesText, setMaxUsesText] = useState("");
  const [maxUsesError, setMaxUsesError] = useState<string>();
  const [created, setCreated] = useState<ClassroomInvite>();
  const [shareNote, setShareNote] = useState<string>();

  const revoke = useCallback(
    (inviteId: string) => revokeClassroomInvite(classroomId, inviteId),
    [classroomId],
  );

  if (classroom.error && !classroom.data) {
    return (
      <Screen>
        <LoadFailed message={classroom.error.message} onRetry={classroom.reload} />
      </Screen>
    );
  }
  if (!classroom.data) {
    return (
      <Screen>
        <LoadingNote label="Loading invites…" />
      </Screen>
    );
  }

  const { name, status, actions } = classroom.data;
  const invitation = `Join ${name} on Harvest Tracker`;

  // Checked before the invites load, because for anyone else that load is refused.
  if (!actions.includes("manage_students")) {
    return (
      <Screen>
        <ErrorNote message="Only this class's educators and Managers can manage its invites." />
      </Screen>
    );
  }
  if (invites.error && !invites.items) {
    return (
      <Screen>
        <LoadFailed message={invites.error.message} onRetry={invites.reload} />
      </Screen>
    );
  }
  if (!invites.items) {
    return (
      <Screen>
        <LoadingNote label="Loading invites…" />
      </Screen>
    );
  }

  async function create() {
    setShareNote(undefined);
    const maxUses = parseMaxUses(maxUsesText);
    if ("error" in maxUses) {
      setMaxUsesError(maxUses.error);
      return;
    }
    setMaxUsesError(undefined);

    let invite: ClassroomInvite | undefined;
    const worked = await creating.run(async () => {
      invite = await createClassroomInvite(classroomId, {
        expiresIn,
        ...(maxUses.value === undefined ? {} : { maxUses: maxUses.value }),
      });
    });
    setCreated(worked ? invite : undefined);
    if (worked) invites.reload();
  }

  // Sharing isn't available everywhere (the web, for one), so the code is always shown to copy too.
  async function share(token: string) {
    setShareNote(undefined);
    try {
      await shareInvite(token, invitation);
    } catch {
      setShareNote("Sharing isn't available here. Copy the code above instead.");
    }
  }

  return (
    <Screen refresh={[invites]}>
      {/* A refresh that failed after a change. The invites below are from before it. */}
      {invites.error ? (
        <LoadFailed message={invites.error.message} onRetry={invites.reload} />
      ) : null}

      <Text style={styles.intro}>
        Members of the organization can join {name} as students with a code. Someone who isn&apos;t
        in the organization yet needs to join it first, with an invite from a manager.
      </Text>

      {status === "archived" ? (
        <Card>
          <Text style={styles.text}>
            This class is archived, so its codes don&apos;t work and new ones can&apos;t be made.
            Bring it back from Class settings to use them again.
          </Text>
        </Card>
      ) : (
        <Card>
          <Text style={styles.heading}>New invite</Text>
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
          <Button label="Create invite" loading={creating.busy} onPress={create} />
        </Card>
      )}

      {created ? (
        <Card style={styles.created}>
          <Text style={styles.heading}>Invite created</Text>
          <Text selectable style={styles.createdCode}>
            {created.token}
          </Text>
          <Text style={styles.detail}>
            Members of the organization with this code can join as students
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
          label="Student"
          revoke={revoke}
          invitation={invitation}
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
  intro: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
  text: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
  heading: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  created: { backgroundColor: Palette.selectedGreen },
  createdCode: { color: Palette.forest, fontSize: 24, fontWeight: "700", letterSpacing: 3 },
  detail: { color: Palette.deepGreen, fontSize: 13, lineHeight: 19 },
  empty: { color: Palette.secondaryText, fontSize: 14, textAlign: "center", padding: 16 },
});
