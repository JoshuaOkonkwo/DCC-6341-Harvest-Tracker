import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { ErrorNote } from "@/components/ui/error-note";
import { OptionPicker } from "@/components/ui/option-picker";
import { Pill } from "@/components/ui/pill";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";

import { changeMemberRole, reinstateMember, removeMember } from "./api";
import { fullName } from "./format";
import { roleOptions } from "./roles";
import type { Member, Role } from "./types";

type MemberRowProps = {
  member: Member;
  // The membership roles a member can be given.
  roles: Role[];
  // False until the roles have loaded, because there is nothing to choose from before then.
  rolesReady: boolean;
  // Removed members can be reinstated; everyone else can have their role changed or be removed.
  removed: boolean;
  // Called after a change succeeds, so the list can refresh.
  onChanged: () => void;
};

type Mode = "idle" | "changing-role" | "confirming-removal";

export function MemberRow({ member, roles, rolesReady, removed, onChanged }: MemberRowProps) {
  const name = fullName(member);
  const [mode, setMode] = useState<Mode>("idle");
  const [roleId, setRoleId] = useState(member.roleId);
  const action = useAction();

  // Runs a change. If it is refused, the server's reason shows on this member.
  async function change(work: () => Promise<unknown>) {
    if (await action.run(work)) {
      setMode("idle");
      onChanged();
    }
  }

  function startChangingRole() {
    setRoleId(member.roleId);
    action.clearError();
    setMode("changing-role");
  }

  function cancel() {
    action.clearError();
    setMode("idle");
  }

  return (
    <Card testID={`member-${member.membershipId}`}>
      <View style={styles.heading}>
        <Text style={styles.name}>{name}</Text>
        <View style={styles.pills}>
          <Pill label={member.roleName} />
          {member.status === "invited" ? <Pill label="Invited" tone="warning" /> : null}
        </View>
      </View>

      {mode === "idle" && removed ? (
        <Button
          label="Reinstate"
          accessibilityLabel={`Reinstate ${name}`}
          variant="secondary"
          loading={action.busy}
          onPress={() => change(() => reinstateMember(member.membershipId))}
        />
      ) : null}

      {mode === "idle" && !removed ? (
        <View style={styles.actions}>
          <Button
            label="Change role"
            accessibilityLabel={`Change role for ${name}`}
            variant="secondary"
            disabled={!rolesReady}
            onPress={startChangingRole}
          />
          <Button
            label="Remove"
            accessibilityLabel={`Remove ${name}`}
            variant="destructive"
            onPress={() => {
              action.clearError();
              setMode("confirming-removal");
            }}
          />
        </View>
      ) : null}

      {mode === "changing-role" ? (
        <View style={styles.panel}>
          <OptionPicker
            label="Role"
            value={roleId}
            onChange={setRoleId}
            options={roleOptions(roles)}
          />
          <Button
            label="Save role"
            accessibilityLabel={`Save role for ${name}`}
            loading={action.busy}
            disabled={roleId === member.roleId}
            onPress={() => change(() => changeMemberRole(member.membershipId, roleId))}
          />
          <Button
            label="Cancel"
            accessibilityLabel={`Cancel changing role for ${name}`}
            variant="secondary"
            disabled={action.busy}
            onPress={cancel}
          />
        </View>
      ) : null}

      {mode === "confirming-removal" ? (
        <ConfirmPanel
          question={`Remove ${name}? They lose access to the organization and its gardens.`}
          confirmLabel="Yes, remove"
          confirmAccessibilityLabel={`Yes, remove ${name}`}
          cancelAccessibilityLabel={`Cancel removing ${name}`}
          busy={action.busy}
          onConfirm={() => change(() => removeMember(member.membershipId))}
          onCancel={cancel}
        />
      ) : null}

      {action.error ? <ErrorNote message={action.error} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 6 },
  name: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  pills: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  actions: { gap: 8 },
  panel: { gap: 12 },
});
