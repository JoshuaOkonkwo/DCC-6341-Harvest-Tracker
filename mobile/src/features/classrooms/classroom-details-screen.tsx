import { useRouter } from "expo-router";
import { useCallback } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Card } from "@/components/ui/card";
import { Fact, FactList } from "@/components/ui/fact-list";
import { LinkGroup, LinkRow } from "@/components/ui/link-row";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { SectionHeader } from "@/components/ui/section-header";
import { Palette } from "@/constants/palette";
import { formatDate } from "@/features/organizations/format";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useResource } from "@/hooks/use-resource";

import { getClassroom } from "./api";
import { classroomContext, studentsLabel } from "./classroom-form";

const PLACE = { educator: "Educator", student: "Student" } as const;

// The class's own page, opened from the gear (for the people who run it) or the ⓘ (for everyone
// else) on its page: who's in it, its invites and settings for those who can use them, and what
// it is, like an organization's own page.
export function ClassroomDetailsScreen({ classroomId }: { classroomId: string }) {
  const router = useRouter();
  const load = useCallback(() => getClassroom(classroomId), [classroomId]);
  const classroom = useResource(load);
  useRefreshOnFocus(classroom.reload);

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
        <LoadingNote label="Loading class…" />
      </Screen>
    );
  }

  const c = classroom.data;
  const open = (page: "people" | "invites" | "settings") =>
    router.push(`/classrooms/${classroomId}/${page}`);

  return (
    <Screen refresh={[classroom]}>
      <View style={styles.identity}>
        <Text accessibilityRole="header" style={styles.name}>
          {c.name}
        </Text>
        {classroomContext(c) ? <Text style={styles.context}>{classroomContext(c)}</Text> : null}
      </View>

      <LinkGroup>
        <LinkRow
          label="People"
          value={c.actions.includes("view_students") ? studentsLabel(c.studentCount) : undefined}
          onPress={() => open("people")}
        />
        {c.actions.includes("manage_students") ? (
          <LinkRow label="Invite students" onPress={() => open("invites")} />
        ) : null}
        {c.actions.includes("edit") ? (
          <LinkRow label="Class settings" onPress={() => open("settings")} />
        ) : null}
      </LinkGroup>

      <SectionHeader title="About" />
      <Card>
        <FactList>
          {c.myRole ? <Fact label="Your place" value={PLACE[c.myRole]} /> : null}
          <Fact label="Status" value={c.status === "archived" ? "Archived" : "Active"} />
          <Fact label="Created" value={formatDate(c.createdAt)} />
        </FactList>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  identity: { gap: 2, paddingTop: 4 },
  name: { color: Palette.forest, fontSize: 20, fontWeight: "600" },
  context: { color: Palette.secondaryText, fontSize: 14 },
});
