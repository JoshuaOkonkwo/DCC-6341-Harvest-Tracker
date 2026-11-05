import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { ErrorNote } from "@/components/ui/error-note";
import { Pill } from "@/components/ui/pill";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";

import { revokeInvite } from "./api";
import { formatDate } from "./format";
import { shareInvite } from "./invite-link";
import type { Invite } from "./types";

type InviteState = "active" | "revoked" | "expired" | "used up";

// "Expired" is worked out from this device's clock, because the API doesn't send a status.
function stateOf(invite: Invite): InviteState {
  if (invite.revokedAt) return "revoked";
  if (invite.expiresAt && Date.parse(invite.expiresAt) < Date.now()) return "expired";
  if (invite.maxUses !== null && invite.useCount >= invite.maxUses) return "used up";
  return "active";
}

function usesText(invite: Invite) {
  if (invite.maxUses === null) {
    return `${invite.useCount} ${invite.useCount === 1 ? "use" : "uses"} so far`;
  }
  return `${invite.useCount} of ${invite.maxUses} ${invite.maxUses === 1 ? "use" : "uses"}`;
}

function expiryText(invite: Invite, state: InviteState) {
  if (!invite.expiresAt) return "Never expires";
  return `${state === "expired" ? "Expired" : "Expires"} ${formatDate(invite.expiresAt)}`;
}

const STATE_LABEL: Record<InviteState, string> = {
  active: "Active",
  revoked: "Revoked",
  expired: "Expired",
  "used up": "Used up",
};

export function InviteRow({ invite, onChanged }: { invite: Invite; onChanged: () => void }) {
  const state = stateOf(invite);
  const [confirming, setConfirming] = useState(false);
  const action = useAction();
  const [shareNote, setShareNote] = useState<string>();

  async function share() {
    setShareNote(undefined);
    try {
      await shareInvite(invite.token);
    } catch {
      setShareNote("Sharing isn't available here. Copy the code above instead.");
    }
  }

  async function revoke() {
    if (await action.run(() => revokeInvite(invite.id))) {
      setConfirming(false);
      onChanged();
    }
  }

  return (
    <Card testID={`invite-${invite.id}`}>
      <Text selectable style={styles.code}>
        {invite.token}
      </Text>
      <View style={styles.pills}>
        <Pill label={invite.roleName} />
        <Pill label={STATE_LABEL[state]} tone={state === "active" ? "green" : "quiet"} />
      </View>
      <Text style={styles.detail}>{usesText(invite)}</Text>
      <Text style={styles.detail}>{expiryText(invite, state)}</Text>

      {state === "active" && !confirming ? (
        <Button
          label="Share"
          accessibilityLabel={`Share invite ${invite.token}`}
          variant="secondary"
          onPress={share}
        />
      ) : null}
      {shareNote ? <ErrorNote message={shareNote} /> : null}

      {state === "active" && !confirming ? (
        <Button
          label="Revoke"
          accessibilityLabel={`Revoke invite ${invite.token}`}
          variant="destructive"
          onPress={() => {
            action.clearError();
            setConfirming(true);
          }}
        />
      ) : null}

      {confirming ? (
        <ConfirmPanel
          question={`Revoke invite ${invite.token}? Nobody will be able to join with it after this.`}
          confirmLabel="Yes, revoke"
          confirmAccessibilityLabel={`Yes, revoke ${invite.token}`}
          cancelAccessibilityLabel={`Cancel revoking ${invite.token}`}
          busy={action.busy}
          onConfirm={revoke}
          onCancel={() => setConfirming(false)}
        />
      ) : null}

      {action.error ? <ErrorNote message={action.error} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  code: { color: Palette.forest, fontSize: 20, fontWeight: "700", letterSpacing: 2 },
  pills: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  detail: { color: Palette.secondaryText, fontSize: 13 },
});
