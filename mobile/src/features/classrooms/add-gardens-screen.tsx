import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { TextField } from "@/components/ui/text-field";
import { Palette } from "@/constants/palette";
import { listGardens } from "@/features/gardens/api";
import { useAction } from "@/hooks/use-action";
import { leaveFlash } from "@/hooks/use-flash";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useResource } from "@/hooks/use-resource";

import { addClassroomGardens, getClassroom, listClassroomGardens } from "./api";
import { Checklist } from "./checklist";
import { gardensFlashKey } from "./classroom-gardens-screen";

// Picks the organization's gardens a class works in. Only Managers get here. Adding a garden
// changes nobody's access, which the note says.
export function AddGardensScreen({ classroomId }: { classroomId: string }) {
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
  return <GardenPicker classroomId={classroomId} organizationId={classroom.data.organizationId} />;
}

function GardenPicker({
  classroomId,
  organizationId,
}: {
  classroomId: string;
  organizationId: string;
}) {
  const router = useRouter();
  const loadPage = useCallback(
    (cursor?: string) => listGardens({ cursor, organizationId }),
    [organizationId],
  );
  const gardens = usePagedResource(loadPage);
  const loadCurrent = useCallback(() => listClassroomGardens(classroomId), [classroomId]);
  const current = useResource(loadCurrent);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const adding = useAction();

  function toggle(id: string) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function add() {
    const ids = [...selected];
    if (await adding.run(() => addClassroomGardens(classroomId, ids))) {
      leaveFlash(
        gardensFlashKey(classroomId),
        ids.length === 1 ? "Added 1 garden." : `Added ${ids.length} gardens.`,
      );
      router.back();
    }
  }

  const error = gardens.error ?? current.error;
  if (error && !(gardens.items && current.data)) {
    return (
      <Screen>
        <LoadFailed
          message={error.message}
          onRetry={() => {
            gardens.reload();
            current.reload();
          }}
        />
      </Screen>
    );
  }
  if (!gardens.items || !current.data) {
    return (
      <Screen>
        <LoadingNote label="Loading gardens…" />
      </Screen>
    );
  }

  const already = new Set(current.data.items.map((garden) => garden.id));
  const available = gardens.items.filter((garden) => !already.has(garden.id));
  const query = search.trim().toLowerCase();
  const shown = available.filter((garden) => garden.name.toLowerCase().includes(query));

  return (
    <Screen>
      <Text style={styles.note}>
        {
          "Adding a garden shows the class where its work happens. It doesn't change who can access the garden."
        }
      </Text>
      {gardens.items.length === 0 ? (
        <Text style={styles.empty}>
          {"This organization has no gardens yet. Create one from the organization's Gardens."}
        </Text>
      ) : available.length === 0 && !gardens.hasMore ? (
        <Text style={styles.empty}>
          {"Every one of the organization's gardens is already on this class."}
        </Text>
      ) : (
        <>
          <TextField label="Search" optional value={search} onChangeText={setSearch} />
          {shown.length === 0 ? (
            <Text style={styles.empty}>No garden matches that name.</Text>
          ) : (
            <Checklist
              items={shown.map((garden) => ({ id: garden.id, label: garden.name }))}
              selected={selected}
              onToggle={toggle}
            />
          )}
          {gardens.moreError ? <ErrorNote message={gardens.moreError} /> : null}
          {gardens.hasMore ? (
            <Button
              label="Show more gardens"
              variant="secondary"
              loading={gardens.loadingMore}
              onPress={gardens.showMore}
            />
          ) : null}
        </>
      )}
      {adding.error ? <ErrorNote message={adding.error} /> : null}
      <View style={styles.actions}>
        <Button
          label={
            selected.size === 0
              ? "Choose gardens to add"
              : selected.size === 1
                ? "Add 1 garden"
                : `Add ${selected.size} gardens`
          }
          disabled={selected.size === 0}
          loading={adding.busy}
          onPress={add}
        />
        <Button
          label="Cancel"
          variant="secondary"
          disabled={adding.busy}
          onPress={() => router.back()}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  note: { color: Palette.secondaryText, fontSize: 13, lineHeight: 19 },
  empty: { color: Palette.secondaryText, fontSize: 14, textAlign: "center", padding: 16 },
  actions: { gap: 12 },
});
