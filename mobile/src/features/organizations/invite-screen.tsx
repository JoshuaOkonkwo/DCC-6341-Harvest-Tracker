import { Image } from "expo-image";
import { useRouter, type Href } from "expo-router";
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
import { classroomFlashKey, leaveFlash, organizationFlashKey } from "@/hooks/use-flash";
import { useResource } from "@/hooks/use-resource";
import { ApiError } from "@/lib/api";

import { lookUpInvite, redeemInvite } from "./api";
import { typeLabel } from "./organization-form";
import type { ClassroomInviteLookup, InviteLookup, OrganizationInviteLookup } from "./types";

// The answer won't change by trying again, so the only way forward is out. 403 is a class code for
// someone not in its organization, and 409 a full organization or an archived class.
function isFinal(error: Error) {
  return error instanceof ApiError && [400, 403, 404, 409].includes(error.status);
}

// "Biology (Period 2)", or just "Biology".
function classroomTitle(invite: ClassroomInviteLookup) {
  return invite.sectionLabel
    ? `${invite.classroomName} (${invite.sectionLabel})`
    : invite.classroomName;
}

// Where the invite leads, with the pages that lead there: an organization's page, or a class under
// its organization's page.
function pagesOf(invite: InviteLookup): Href[] {
  const organization = `/organizations/${invite.organizationId}` as Href;
  if (invite.kind === "organization") return [organization];
  return [organization, `/classrooms/${invite.classroomId}` as Href];
}

// What the page it opens says.
function flashOf(invite: InviteLookup, joined: boolean): [string, string] {
  if (invite.kind === "organization") {
    return [
      organizationFlashKey(invite.organizationId),
      joined
        ? `You've joined ${invite.organizationName}.`
        : `You're already a member of ${invite.organizationName}.`,
    ];
  }
  return [
    classroomFlashKey(invite.classroomId),
    joined
      ? `You've joined ${invite.classroomName}.`
      : `You're already in ${invite.classroomName}.`,
  ];
}

// Asks before joining, because a link should never change anything just by being opened. The same
// page takes an organization's code and a class's.
export function InviteScreen({ token }: { token: string }) {
  const router = useRouter();
  const load = useCallback(() => lookUpInvite(token), [token]);
  const { data: invite, error, reload } = useResource(load);
  const joining = useAction();

  // Opened from a link that started the app, nothing is behind this screen. Organizations and the
  // pages that lead to the invite's page go underneath, so there's a way back.
  const openInvitePage = useCallback(
    (found: InviteLookup, joined: boolean) => {
      leaveFlash(...flashOf(found, joined));
      const pages = pagesOf(found);
      if (router.canGoBack()) {
        router.replace(pages[pages.length - 1]);
        return;
      }
      router.replace("/organizations");
      for (const page of pages) router.push(page);
    },
    [router],
  );

  // Someone already in the organization or class goes straight to it, and is told why they didn't
  // join.
  useEffect(() => {
    if (invite?.alreadyMember) openInvitePage(invite, false);
  }, [invite, openInvitePage]);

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
    if (await joining.run(() => redeemInvite(token))) openInvitePage(invite, true);
  }

  return (
    <Screen>
      <Card>
        <InviteLogo url={invite.logoUrl} />
        {invite.kind === "organization" ? (
          <OrganizationInvite invite={invite} />
        ) : (
          <ClassroomInvite invite={invite} />
        )}
        {joining.error ? <ErrorNote message={joining.error} /> : null}
        <Button label="Join" loading={joining.busy} onPress={join} />
        <Button label="Not now" variant="secondary" disabled={joining.busy} onPress={notNow} />
      </Card>
    </Screen>
  );
}

// The organization's logo, so someone can tell it's the right one before joining. Decorative: the
// organization's name is written below it. Nothing is shown when it has no logo.
function InviteLogo({ url }: { url: string | null }) {
  if (!url) return null;
  return (
    <View
      style={styles.logo}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Image
        testID="invite-logo"
        source={{ uri: url }}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        transition={150}
      />
    </View>
  );
}

function OrganizationInvite({ invite }: { invite: OrganizationInviteLookup }) {
  return (
    <>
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
    </>
  );
}

// Classes never change garden access, so joining one is only about the class.
function ClassroomInvite({ invite }: { invite: ClassroomInviteLookup }) {
  const educators = invite.educators.map((e) => `${e.firstName} ${e.lastName}`).join(", ");
  return (
    <>
      <Text accessibilityRole="header" style={styles.title}>
        {`Join ${classroomTitle(invite)}?`}
      </Text>
      <View style={styles.facts}>
        <FactList>
          <Fact label="Organization" value={invite.organizationName} />
          <Fact label="Educators" value={educators || "None yet"} />
          <Fact label="You'll join as" value="Student" />
        </FactList>
      </View>
      <Text style={styles.text}>
        {"Joining a class doesn't change which gardens you can see or work in."}
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  logo: {
    width: 64,
    height: 64,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: Palette.softGreen,
  },
  title: { color: Palette.forest, fontSize: 18, fontWeight: "700" },
  facts: { paddingVertical: 4 },
  text: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
});
