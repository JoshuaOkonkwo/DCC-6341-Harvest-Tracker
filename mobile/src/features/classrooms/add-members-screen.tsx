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
import { useAction } from "@/hooks/use-action";
import { leaveFlash } from "@/hooks/use-flash";
import { usePagedResource } from "@/hooks/use-paged-resource";

import { addClassroomMembers, listClassroomCandidates } from "./api";
import { Checklist } from "./checklist";
import { fullName } from "./classroom-form";
import { peopleFlashKey } from "./people-screen";
import type { ClassroomRole } from "./types";

const WORDS: Record<ClassroomRole, { one: string; many: string; none: string }> = {
  student: {
    one: "student",
    many: "students",
    none: "Everyone in the organization is already in this class.",
  },
  educator: {
    one: "educator",
    many: "educators",
    none: "No one else can be an educator. Educators must be Managers or Contributors.",
  },
};

// Picks members of the organization to add to the class as students or educators. Everyone the
// API offers is someone who isn't in the class yet; educators must be able to teach.
export function AddMembersScreen({
  classroomId,
  role,
}: {
  classroomId: string;
  role: ClassroomRole;
}) {
  const router = useRouter();
  const loadPage = useCallback(
    (cursor?: string) => listClassroomCandidates(classroomId, { role, cursor }),
    [classroomId, role],
  );
  const candidates = usePagedResource(loadPage);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const adding = useAction();
  const words = WORDS[role];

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
    const added = await adding.run(() => addClassroomMembers(classroomId, role, ids));
    if (added) {
      leaveFlash(
        peopleFlashKey(classroomId),
        ids.length === 1 ? `Added 1 ${words.one}.` : `Added ${ids.length} ${words.many}.`,
      );
      router.back();
    }
  }

  if (candidates.error && !candidates.items) {
    return (
      <Screen>
        <LoadFailed message={candidates.error.message} onRetry={candidates.reload} />
      </Screen>
    );
  }
  if (!candidates.items) {
    return (
      <Screen>
        <LoadingNote label="Loading members…" />
      </Screen>
    );
  }

  const query = search.trim().toLowerCase();
  const shown = candidates.items.filter((c) => fullName(c).toLowerCase().includes(query));

  return (
    <Screen>
      {candidates.items.length === 0 ? (
        <Text style={styles.empty}>{words.none}</Text>
      ) : (
        <>
          <TextField label="Search" optional value={search} onChangeText={setSearch} />
          {shown.length === 0 ? (
            <Text style={styles.empty}>No one matches that name.</Text>
          ) : (
            <Checklist
              items={shown.map((c) => ({
                id: c.organizationMembershipId,
                label: fullName(c),
                detail: c.roleName,
              }))}
              selected={selected}
              onToggle={toggle}
            />
          )}
          {candidates.moreError ? <ErrorNote message={candidates.moreError} /> : null}
          {candidates.hasMore ? (
            <Button
              label="Show more people"
              variant="secondary"
              loading={candidates.loadingMore}
              onPress={candidates.showMore}
            />
          ) : null}
        </>
      )}
      {adding.error ? <ErrorNote message={adding.error} /> : null}
      <View style={styles.actions}>
        <Button
          label={
            selected.size === 0
              ? `Choose ${words.many} to add`
              : selected.size === 1
                ? `Add 1 ${words.one}`
                : `Add ${selected.size} ${words.many}`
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
  empty: { color: Palette.secondaryText, fontSize: 14, textAlign: "center", padding: 16 },
  actions: { gap: 12 },
});
