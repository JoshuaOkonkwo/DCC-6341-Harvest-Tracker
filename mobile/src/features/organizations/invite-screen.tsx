import { useRouter } from "expo-router";
import { useCallback, useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorNote } from "@/components/ui/error-note";
import { Fact, FactList } from "@/components/ui/fact-list";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";
import { leaveFlash, organizationFlashKey } from "@/hooks/use-flash";
import { useResource } from "@/hooks/use-resource";
import { ApiError } from "@/lib/api";

import { lookUpInvite, redeemInvite } from "./api";
import { typeLabel } from "./organization-form";

// The answer won't change by trying again, so the only way forward is out.
function isFinal(error: Error) {
  return error instanceof ApiError && [400, 404, 409].includes(error.status);
}

// Asks before joining, because a link should never change anything just by being opened.
export function InviteScreen({ token }: { token: string }) {
  const router = useRouter();
  const load = useCallback(() => lookUpInvite(token), [token]);
  const { data: invite, error, reload } = useResource(load);
  const joining = useAction();

  // Opened from a link that started the app, nothing is behind this screen. Organizations goes there,
  // so the organization has a way back.
  const openOrganization = useCallback(
    (organizationId: string) => {
      if (router.canGoBack()) {
        router.replace(`/organizations/${organizationId}`);
        return;
      }
      router.replace("/organizations");
      router.push(`/organizations/${organizationId}`);
    },
    [router],
  );

  // Someone already in the organization goes straight to it, and is told why they didn't join.
  const alreadyMemberOf = invite?.alreadyMember ? invite.organizationId : undefined;
  const alreadyMemberName = invite?.organizationName;
  useEffect(() => {
    if (!alreadyMemberOf) return;
    leaveFlash(
      organizationFlashKey(alreadyMemberOf),
      `You're already a member of ${alreadyMemberName}.`,
    );
    openOrganization(alreadyMemberOf);
  }, [alreadyMemberOf, alreadyMemberName, openOrganization]);

  const notNow = () => router.replace("/organizations");

  if (error) {
    return (
      <Screen>
        {isFinal(error) ? (
          <ErrorNote message={error.message} />
        ) : (
          <LoadFailed message={error.message} onRetry={reload} />
        )}
        <Button label="Go to Organizations" variant="secondary" onPress={notNow} />
      </Screen>
    );
  }

  if (!invite || invite.alreadyMember) {
    return (
      <Screen>
        <LoadingNote label="Opening the invite…" />
      </Screen>
    );
  }

  async function join() {
    if (!invite) return;
    const { organizationId, organizationName } = invite;
    if (await joining.run(() => redeemInvite(token))) {
      leaveFlash(organizationFlashKey(organizationId), `You've joined ${organizationName}.`);
      openOrganization(organizationId);
    }
  }

  return (
    <Screen>
      <Card>
        <Text accessibilityRole="header" style={styles.title}>
          {`Join ${invite.organizationName}?`}
        </Text>
        <View style={styles.facts}>
          <FactList>
            <Fact label="Type" value={typeLabel(invite.organizationType)} />
            <Fact label="Your role" value={invite.roleName} />
          </FactList>
        </View>
        <Text style={styles.text}>{"Your personal gardens stay private and won't change."}</Text>
        {!invite.roleCanViewGardens ? (
          <Text style={styles.text}>
            {"This role doesn't include seeing the organization's gardens."}
          </Text>
        ) : null}
        {joining.error ? <ErrorNote message={joining.error} /> : null}
        <Button label="Join" loading={joining.busy} onPress={join} />
        <Button label="Not now" variant="secondary" disabled={joining.busy} onPress={notNow} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: Palette.forest, fontSize: 18, fontWeight: "700" },
  facts: { paddingVertical: 4 },
  text: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
});
