import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { ExpandableText } from "@/components/ui/expandable-text";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SuccessNote } from "@/components/ui/success-note";
import { Palette } from "@/constants/palette";
import { ActivitiesSection } from "@/features/activities/activities-screen";
import { BannerPage } from "@/features/organizations/banner-page";
import { OrganizationBanner } from "@/features/organizations/organization-art";
import { classroomFlashKey, useFlash } from "@/hooks/use-flash";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useResource } from "@/hooks/use-resource";

import { getClassroom } from "./api";
import { ClassroomGardensSection } from "./classroom-gardens-screen";
import { classroomContext } from "./classroom-form";

// One class, laid out like its organization's page: a banner in the class's colour, its name, then
// its activities or its gardens, one at a time. The top bar opens the class's own page (people,
// invites, settings, what it is): a gear for the people who run it, an ⓘ for everyone else.
export function ClassroomScreen({ classroomId }: { classroomId: string }) {
  const router = useRouter();
  const load = useCallback(() => getClassroom(classroomId), [classroomId]);
  const classroom = useResource(load);
  useRefreshOnFocus(classroom.reload);
  const flash = useFlash(classroomFlashKey(classroomId));
  const [tab, setTab] = useState<"activities" | "gardens">("activities");

  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/organizations");
  };

  const c = classroom.data;
  if (!c) {
    return (
      <BannerPage refresh={[]} bar={{ title: "", noun: "class", onBack: back }}>
        {classroom.error ? (
          <LoadFailed message={classroom.error.message} onRetry={classroom.reload} />
        ) : (
          <LoadingNote label="Loading class…" />
        )}
      </BannerPage>
    );
  }

  const runsIt = c.actions.some(
    (action) => action === "edit" || action === "manage_students" || action === "manage_educators",
  );
  const showDetails = () => router.push(`/classrooms/${classroomId}/details`);

  return (
    <BannerPage
      banner={<OrganizationBanner organization={{ id: c.id, color: c.color }} />}
      refresh={[classroom]}
      bar={{
        title: c.name,
        noun: "class",
        onBack: back,
        onOptions: runsIt ? showDetails : undefined,
        onAbout: runsIt ? undefined : showDetails,
        onInvite: c.actions.includes("manage_students")
          ? () => router.push(`/classrooms/${classroomId}/invites`)
          : undefined,
        inviteLabel: "Invite students",
      }}
    >
      <View style={styles.identity}>
        <Text accessibilityRole="header" style={styles.name}>
          {c.name}
        </Text>
        {classroomContext(c) ? <Text style={styles.context}>{classroomContext(c)}</Text> : null}
        {c.status === "archived" ? <Text style={styles.context}>Archived</Text> : null}
        {c.description ? (
          <View style={styles.description}>
            <ExpandableText text={c.description} style={styles.descriptionText} />
          </View>
        ) : null}
      </View>

      {flash.message ? <SuccessNote message={flash.message} /> : null}
      {/* A refresh that failed. What's shown is from before it. */}
      {classroom.error ? (
        <LoadFailed message={classroom.error.message} onRetry={classroom.reload} />
      ) : null}

      <View style={styles.tabs}>
        <SegmentedControl
          label="Show"
          options={[
            { value: "activities", label: "Activities" },
            { value: "gardens", label: "Gardens" },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>
      {tab === "activities" ? (
        <ActivitiesSection classroom={c} />
      ) : (
        <ClassroomGardensSection classroom={c} />
      )}
    </BannerPage>
  );
}

const styles = StyleSheet.create({
  identity: { gap: 4, paddingTop: 16 },
  name: { color: Palette.forest, fontSize: 22, fontWeight: "700" },
  context: { color: Palette.secondaryText, fontSize: 13 },
  description: { marginTop: 4 },
  descriptionText: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
  tabs: { marginTop: 4 },
});
