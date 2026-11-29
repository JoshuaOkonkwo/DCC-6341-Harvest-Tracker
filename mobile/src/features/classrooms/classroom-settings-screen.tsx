import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";
import { classroomFlashKey, leaveFlash, organizationFlashKey } from "@/hooks/use-flash";
import { useResource } from "@/hooks/use-resource";

import { deleteClassroom, getClassroom, updateClassroom, type NewClassroom } from "./api";
import { classroomChangesFrom } from "./classroom-form";
import { ClassroomForm } from "./classroom-form-view";
import type { Classroom } from "./types";

// Changes a class, archives it or brings it back, and, for Managers, deletes it. Archiving is the
// usual way to end a class: it keeps everything, and students stop seeing it.
export function ClassroomSettingsScreen({ classroomId }: { classroomId: string }) {
  const load = useCallback(() => getClassroom(classroomId), [classroomId]);
  const classroom = useResource(load);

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
  return <Settings classroom={classroom.data} />;
}

function Settings({ classroom }: { classroom: Classroom }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState<"archive" | "delete">();
  const acting = useAction();
  const archived = classroom.status === "archived";

  async function save(values: NewClassroom) {
    const changes = classroomChangesFrom(classroom, values);
    if (Object.keys(changes).length > 0) {
      await updateClassroom(classroom.id, changes);
      leaveFlash(classroomFlashKey(classroom.id), "Class saved.");
    }
    router.back();
  }

  async function setArchived(next: boolean) {
    const done = await acting.run(() =>
      updateClassroom(classroom.id, { status: next ? "archived" : "active" }),
    );
    if (done) {
      leaveFlash(
        classroomFlashKey(classroom.id),
        next ? "Class archived. Students no longer see it." : "Class brought back.",
      );
      router.back();
    } else {
      setConfirming(undefined);
    }
  }

  async function remove() {
    if (await acting.run(() => deleteClassroom(classroom.id))) {
      leaveFlash(organizationFlashKey(classroom.organizationId), `Deleted ${classroom.name}.`);
      // Back past this class's own pages, which no longer exist.
      router.dismissTo(`/organizations/${classroom.organizationId}`);
    } else {
      setConfirming(undefined);
    }
  }

  return (
    <Screen>
      <Card>
        <ClassroomForm
          initial={classroom}
          submitLabel="Save changes"
          onSubmit={save}
          onCancel={() => router.back()}
        />
      </Card>

      <Text accessibilityRole="header" style={styles.heading}>
        {archived ? "Archived" : "End the class"}
      </Text>
      {acting.error ? <ErrorNote message={acting.error} /> : null}
      <View style={styles.actions}>
        {archived ? (
          <Button
            label="Bring the class back"
            variant="secondary"
            loading={acting.busy}
            onPress={() => setArchived(false)}
          />
        ) : confirming === "archive" ? (
          <ConfirmPanel
            question={`Archive ${classroom.name}? Its members and gardens are kept, and students stop seeing it. You can bring it back later.`}
            confirmLabel="Yes, archive"
            confirmAccessibilityLabel={`Yes, archive ${classroom.name}`}
            cancelAccessibilityLabel={`Cancel archiving ${classroom.name}`}
            busy={acting.busy}
            onConfirm={() => setArchived(true)}
            onCancel={() => setConfirming(undefined)}
          />
        ) : (
          <Button
            label="Archive class"
            variant="secondary"
            onPress={() => {
              acting.clearError();
              setConfirming("archive");
            }}
          />
        )}

        {classroom.actions.includes("delete") ? (
          confirming === "delete" ? (
            <ConfirmPanel
              question={`Delete ${classroom.name}? The class, its list of members and gardens, and its activities are removed for good. Garden records stay.`}
              confirmLabel="Yes, delete"
              confirmAccessibilityLabel={`Yes, delete ${classroom.name}`}
              cancelAccessibilityLabel={`Cancel deleting ${classroom.name}`}
              busy={acting.busy}
              onConfirm={remove}
              onCancel={() => setConfirming(undefined)}
            />
          ) : (
            <Button
              label="Delete class"
              variant="destructive"
              onPress={() => {
                acting.clearError();
                setConfirming("delete");
              }}
            />
          )
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { color: Palette.forest, fontSize: 16, fontWeight: "700", marginTop: 8 },
  actions: { gap: 12 },
});
