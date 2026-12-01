import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";

import { Button } from "@/components/ui/button";
import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { SectionHeader } from "@/components/ui/section-header";
import { SuccessNote } from "@/components/ui/success-note";
import { useRefreshOnPull } from "@/components/ui/pull-to-refresh";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";
import { useFlash } from "@/hooks/use-flash";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useResource } from "@/hooks/use-resource";

import { getClassroom, listClassroomMembers, removeClassroomMember } from "./api";
import { fullName } from "./classroom-form";
import { RemoveButton } from "./remove-button";
import type { ClassroomMember, ClassroomRole } from "./types";

// The key for messages meant for a class's People page.
export function peopleFlashKey(classroomId: string) {
  return `classroom-people:${classroomId}`;
}

// A class's educators, then its students. Everyone who can see the class sees its educators; only
// its educators and Managers see its students, and add or remove them. Only Managers add or remove
// educators. Removing someone starts from the list's Edit, which shows a × on each person until
// Done, as on the class's Gardens.
export function PeopleScreen({ classroomId }: { classroomId: string }) {
  const router = useRouter();
  const load = useCallback(() => getClassroom(classroomId), [classroomId]);
  const classroom = useResource(load);
  const flash = useFlash(peopleFlashKey(classroomId));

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

  const { actions } = classroom.data;
  const add = (role: ClassroomRole) =>
    router.push(`/classrooms/${classroomId}/add-${role === "student" ? "students" : "educators"}`);

  return (
    <Screen refresh={[classroom]}>
      {flash.message ? <SuccessNote message={flash.message} /> : null}
      <MemberList
        classroomId={classroomId}
        role="educator"
        canRemove={actions.includes("manage_educators")}
        onAdd={actions.includes("manage_educators") ? () => add("educator") : undefined}
      />
      {actions.includes("view_students") ? (
        <MemberList
          classroomId={classroomId}
          role="student"
          canRemove={actions.includes("manage_students")}
          onAdd={actions.includes("manage_students") ? () => add("student") : undefined}
        />
      ) : null}
    </Screen>
  );
}

const TITLE: Record<ClassroomRole, string> = { educator: "Educators", student: "Students" };
const EMPTY: Record<ClassroomRole, string> = {
  educator: "This class has no educators yet.",
  student: "This class has no students yet.",
};

function MemberList({
  classroomId,
  role,
  canRemove,
  onAdd,
}: {
  classroomId: string;
  role: ClassroomRole;
  canRemove: boolean;
  onAdd?: () => void;
}) {
  const loadPage = useCallback(
    (cursor?: string) => listClassroomMembers(classroomId, { role, cursor }),
    [classroomId, role],
  );
  const members = usePagedResource(loadPage);
  useRefreshOnFocus(members.reload);
  useRefreshOnPull(members);
  const noun = role === "student" ? "students" : "educators";
  const [editingOn, setEditing] = useState(false);
  const canEdit = canRemove && !!members.items && members.items.length > 0;
  const editing = editingOn && canEdit;

  return (
    <View style={styles.section}>
      <SectionHeader
        title={TITLE[role]}
        action={
          onAdd ? { label: "Add", accessibilityLabel: `Add ${noun}`, onPress: onAdd } : undefined
        }
        link={
          canEdit
            ? {
                label: editing ? "Done" : "Edit",
                accessibilityLabel: editing ? `Done editing ${noun}` : `Edit ${noun}`,
                onPress: () => setEditing(!editing),
              }
            : undefined
        }
      />
      {members.error && !members.items ? (
        <LoadFailed message={members.error.message} onRetry={members.reload} />
      ) : !members.items ? (
        <LoadingNote label={`Loading ${noun}…`} />
      ) : (
        <>
          {members.items.length === 0 ? <Text style={styles.empty}>{EMPTY[role]}</Text> : null}
          {members.items.map((member) => (
            <MemberRow
              key={member.id}
              member={member}
              editing={editing}
              onRemoved={members.reload}
            />
          ))}
          {members.moreError ? <ErrorNote message={members.moreError} /> : null}
          {members.hasMore ? (
            <Button
              label={`Show more ${noun}`}
              variant="secondary"
              loading={members.loadingMore}
              onPress={members.showMore}
            />
          ) : null}
        </>
      )}
    </View>
  );
}

function MemberRow({
  member,
  editing,
  onRemoved,
}: {
  member: ClassroomMember;
  editing: boolean;
  onRemoved: () => void;
}) {
  const [confirmingOn, setConfirming] = useState(false);
  const confirming = confirmingOn && editing;
  const removing = useAction();
  const name = fullName(member);

  async function remove() {
    if (await removing.run(() => removeClassroomMember(member.id))) onRemoved();
    else setConfirming(false);
  }

  return (
    <View style={styles.row}>
      <View style={styles.rowLine}>
        <Text style={styles.name}>{name}</Text>
        {editing && !confirming ? (
          <Animated.View entering={FadeIn.duration(200)} exiting={FadeOut.duration(150)}>
            <RemoveButton
              label={`Remove ${name} from this class`}
              onPress={() => {
                removing.clearError();
                setConfirming(true);
              }}
            />
          </Animated.View>
        ) : null}
      </View>
      {confirming ? (
        <ConfirmPanel
          question={`Take ${name} out of this class? Their garden records stay.`}
          confirmLabel="Yes, remove"
          confirmAccessibilityLabel={`Yes, remove ${name}`}
          cancelAccessibilityLabel={`Cancel removing ${name}`}
          busy={removing.busy}
          onConfirm={remove}
          onCancel={() => setConfirming(false)}
        />
      ) : null}
      {removing.error ? <ErrorNote message={removing.error} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  empty: { color: Palette.secondaryText, fontSize: 14 },
  row: {
    gap: 10,
    backgroundColor: Palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: 12,
  },
  rowLine: { flexDirection: "row", alignItems: "center", gap: 12 },
  name: { flex: 1, color: Palette.forest, fontSize: 15, fontWeight: "600" },
});
