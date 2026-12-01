import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";

import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { ErrorNote } from "@/components/ui/error-note";
import { LinkCard } from "@/components/ui/link-card";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { useRefreshOnPull } from "@/components/ui/pull-to-refresh";
import { Screen } from "@/components/ui/screen";
import { SectionHeader } from "@/components/ui/section-header";
import { SuccessNote } from "@/components/ui/success-note";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";
import { useFlash } from "@/hooks/use-flash";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useResource } from "@/hooks/use-resource";

import { getClassroom, listClassroomGardens, removeClassroomGarden } from "./api";
import { RemoveButton } from "./remove-button";
import type { Classroom, ClassroomGarden } from "./types";

// The key for messages meant for a class's Gardens page.
export function gardensFlashKey(classroomId: string) {
  return `classroom-gardens:${classroomId}`;
}

// A class's gardens, on a page of their own.
export function ClassroomGardensScreen({ classroomId }: { classroomId: string }) {
  const loadClassroom = useCallback(() => getClassroom(classroomId), [classroomId]);
  const classroom = useResource(loadClassroom);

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
        <LoadingNote label="Loading gardens…" />
      </Screen>
    );
  }

  return (
    <Screen refresh={[classroom]}>
      <ClassroomGardensSection classroom={classroom.data} />
    </Screen>
  );
}

// The gardens a class works in. Listing a garden on a class gives nobody access to it, so its
// educators and Managers are told when some students can't record there; Managers can go straight
// to the garden's access page to change that. Only Managers add or take off gardens: taking one
// off starts from Edit, which shows a × on each garden until Done, so the list isn't covered in
// red buttons the rest of the time.
export function ClassroomGardensSection({ classroom }: { classroom: Classroom }) {
  const router = useRouter();
  const classroomId = classroom.id;
  const loadGardens = useCallback(() => listClassroomGardens(classroomId), [classroomId]);
  const gardens = useResource(loadGardens);
  useRefreshOnFocus(gardens.reload);
  useRefreshOnPull(gardens);
  const flash = useFlash(gardensFlashKey(classroomId));
  const canManage = classroom.actions.includes("manage_gardens");
  const items = gardens.data?.items;
  const [editingOn, setEditing] = useState(false);
  const canEdit = canManage && !!items && items.length > 0;
  const editing = editingOn && canEdit;

  return (
    <>
      {flash.message ? <SuccessNote message={flash.message} /> : null}
      <SectionHeader
        title="Gardens"
        action={
          canManage
            ? {
                label: "Add",
                accessibilityLabel: "Add gardens",
                onPress: () => router.push(`/classrooms/${classroomId}/add-gardens`),
              }
            : undefined
        }
        link={
          canEdit
            ? {
                label: editing ? "Done" : "Edit",
                accessibilityLabel: editing ? "Done editing gardens" : "Edit gardens",
                onPress: () => setEditing(!editing),
              }
            : undefined
        }
      />
      {gardens.error ? (
        <LoadFailed message={gardens.error.message} onRetry={gardens.reload} />
      ) : null}
      {!items ? (
        gardens.error ? null : (
          <LoadingNote label="Loading gardens…" />
        )
      ) : items.length === 0 ? (
        <Text style={styles.empty}>
          {canManage
            ? "This class has no gardens yet. Add the ones it works in."
            : "This class has no gardens you can see yet."}
        </Text>
      ) : (
        items.map((garden) => (
          <GardenRow
            key={garden.id}
            classroomId={classroomId}
            organizationId={classroom.organizationId}
            garden={garden}
            canManage={canManage}
            editing={editing}
            onChanged={gardens.reload}
          />
        ))
      )}
    </>
  );
}

function GardenRow({
  classroomId,
  organizationId,
  garden,
  canManage,
  editing,
  onChanged,
}: {
  classroomId: string;
  organizationId: string;
  garden: ClassroomGarden;
  canManage: boolean;
  editing: boolean;
  onChanged: () => void;
}) {
  const router = useRouter();
  const [confirmingOn, setConfirming] = useState(false);
  const confirming = confirmingOn && editing;
  const removing = useAction();
  const cantRecord = garden.studentsWhoCantRecord ?? 0;

  async function remove() {
    if (await removing.run(() => removeClassroomGarden(classroomId, garden.id))) onChanged();
    else setConfirming(false);
  }

  return (
    <View style={styles.row}>
      <View style={styles.cardLine}>
        {/* The card narrows smoothly to make room for the ×. Its text wraps to the new width
            straight away, and the card's edge follows. */}
        <Animated.View layout={LinearTransition.duration(200)} style={styles.card}>
          <LinkCard
            label={`Open ${garden.name}`}
            disabled={editing}
            onPress={() => router.push(`/gardens/${garden.id}`)}
          >
            <Text style={styles.name} numberOfLines={2}>
              {garden.name}
            </Text>
            {garden.description ? (
              <Text style={styles.description} numberOfLines={2}>
                {garden.description}
              </Text>
            ) : null}
          </LinkCard>
        </Animated.View>
        {editing && !confirming ? (
          <Animated.View entering={FadeIn.duration(200)} exiting={FadeOut.duration(150)}>
            <RemoveButton
              label={`Take ${garden.name} off this class`}
              onPress={() => {
                removing.clearError();
                setConfirming(true);
              }}
            />
          </Animated.View>
        ) : null}
      </View>
      {cantRecord > 0 ? (
        <View accessible accessibilityRole="alert" style={styles.warning}>
          <Text style={styles.warningText}>
            {cantRecord === 1
              ? "1 student in this class can't record observations here."
              : `${cantRecord} students in this class can't record observations here.`}
          </Text>
          {canManage ? (
            <Pressable
              accessibilityRole="link"
              hitSlop={8}
              onPress={() =>
                router.push(`/gardens/${garden.id}/access?organizationId=${organizationId}`)
              }
            >
              <Text style={styles.warningLink}>Change who can access it</Text>
            </Pressable>
          ) : (
            <Text style={styles.warningText}>A Manager can give them access.</Text>
          )}
        </View>
      ) : null}
      {confirming ? (
        <ConfirmPanel
          question={`Take ${garden.name} off this class? The garden and its records stay, and nobody's access changes.`}
          confirmLabel="Yes, take it off"
          confirmAccessibilityLabel={`Yes, take ${garden.name} off this class`}
          cancelAccessibilityLabel={`Keep ${garden.name} on this class`}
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
  empty: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
  row: { gap: 8 },
  cardLine: { flexDirection: "row", alignItems: "center", gap: 12 },
  card: { flex: 1 },
  name: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  description: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
  warning: {
    gap: 4,
    backgroundColor: Palette.warningSurface,
    borderRadius: 12,
    padding: 12,
  },
  warningText: { color: Palette.warningText, fontSize: 13, lineHeight: 19 },
  warningLink: { color: Palette.actionGreen, fontSize: 13, fontWeight: "700" },
});
