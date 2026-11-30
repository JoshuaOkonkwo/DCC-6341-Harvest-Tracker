import { useRouter } from "expo-router";
import { useCallback } from "react";
import { StyleSheet, Text, View } from "react-native";

import { LinkGroup, LinkRow } from "@/components/ui/link-row";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Pill } from "@/components/ui/pill";
import { Screen } from "@/components/ui/screen";
import { SuccessNote } from "@/components/ui/success-note";
import { ExpandableText } from "@/components/ui/expandable-text";
import { Palette } from "@/constants/palette";
import { classroomFlashKey, useFlash } from "@/hooks/use-flash";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useResource } from "@/hooks/use-resource";

import { getClassroom } from "./api";
import { fullName, studentsLabel } from "./classroom-form";
import { colorOf } from "@/constants/card-colors";

// One class, laid out like a Canvas course: a header in the class's colour, then a row for each
// part of it. Later stories add rows (such as files) rather than tabs that would start empty.
export function ClassroomScreen({ classroomId }: { classroomId: string }) {
  const router = useRouter();
  const load = useCallback(() => getClassroom(classroomId), [classroomId]);
  const classroom = useResource(load);
  useRefreshOnFocus(classroom.reload);
  const flash = useFlash(classroomFlashKey(classroomId));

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
  const open = (page: "activities" | "gardens" | "people" | "invites" | "settings") =>
    router.push(`/classrooms/${classroomId}/${page}`);
  const educators = c.educators.map(fullName).join(", ");
  const seesStudents = c.actions.includes("view_students");

  return (
    <Screen refresh={[classroom]}>
      <View style={[styles.header, { backgroundColor: colorOf(c.color) }]}>
        <Text accessibilityRole="header" style={styles.name}>
          {c.name}
        </Text>
        {c.sectionLabel ? <Text style={styles.section}>{c.sectionLabel}</Text> : null}
        {c.description ? (
          <ExpandableText
            text={c.description}
            style={styles.description}
            toggleColor={Palette.white}
          />
        ) : null}
        <Text style={styles.educators}>
          {educators ? `Educators: ${educators}` : "No educators yet"}
        </Text>
      </View>
      {c.status === "archived" ? <Pill label="Archived" tone="warning" /> : null}
      {flash.message ? <SuccessNote message={flash.message} /> : null}
      {classroom.error ? (
        <LoadFailed message={classroom.error.message} onRetry={classroom.reload} />
      ) : null}

      <LinkGroup>
        <LinkRow label="Activities" onPress={() => open("activities")} />
        <LinkRow label="Gardens" onPress={() => open("gardens")} />
        <LinkRow
          label="People"
          value={seesStudents ? studentsLabel(c.studentCount) : undefined}
          onPress={() => open("people")}
        />
        {c.actions.includes("manage_students") ? (
          <LinkRow label="Invite students" onPress={() => open("invites")} />
        ) : null}
        {c.actions.includes("edit") ? (
          <LinkRow label="Class settings" onPress={() => open("settings")} />
        ) : null}
      </LinkGroup>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { borderRadius: 24, padding: 20, gap: 6 },
  name: { color: Palette.white, fontSize: 22, fontWeight: "700" },
  section: { color: Palette.white, fontSize: 14, fontWeight: "600" },
  description: { color: Palette.white, fontSize: 14, lineHeight: 21 },
  educators: { color: Palette.white, fontSize: 13, marginTop: 4 },
});
