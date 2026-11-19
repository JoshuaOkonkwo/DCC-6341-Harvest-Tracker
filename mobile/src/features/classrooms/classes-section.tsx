import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { OptionPicker } from "@/components/ui/option-picker";
import { SectionHeader } from "@/components/ui/section-header";
import { useRefreshOnPull } from "@/components/ui/pull-to-refresh";
import { Palette } from "@/constants/palette";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";

import { listClassrooms } from "./api";
import { ClassroomCard } from "./classroom-card";
import type { ClassroomScope } from "./types";

const EMPTY: Record<ClassroomScope, string> = {
  mine: "You're not in any classes yet.",
  all: "This organization has no classes yet.",
  archived: "No classes have been archived.",
};

// An educational organization's classes, on its page. Students see their own classes. People who
// can teach (teach_classes) can also show every class, or the archived ones. Managers
// (manage_classrooms) can create one.
export function ClassesSection({
  organizationId,
  capabilities,
}: {
  organizationId: string;
  capabilities: string[];
}) {
  const router = useRouter();
  const [scope, setScope] = useState<ClassroomScope>("mine");
  const canCreate = capabilities.includes("manage_classrooms");
  const canSeeAll = capabilities.includes("teach_classes");
  const create = () => router.push(`/organizations/${organizationId}/classrooms/new`);
  const join = () => router.push("/organizations/join");

  return (
    <View style={styles.section}>
      <SectionHeader
        title="Classes"
        action={
          canCreate
            ? { label: "New", accessibilityLabel: "Create class", onPress: create }
            : undefined
        }
      />
      {canSeeAll ? (
        <OptionPicker
          label="Show"
          value={scope}
          onChange={setScope}
          options={[
            { value: "mine", label: "My classes" },
            { value: "all", label: "All classes" },
            { value: "archived", label: "Archived" },
          ]}
        />
      ) : null}
      {/* Keyed by scope, so switching starts a fresh list instead of briefly showing the other. */}
      <ClassList
        key={scope}
        organizationId={organizationId}
        scope={scope}
        canCreate={canCreate}
        onCreate={create}
      />
      {/* A teacher can share a code instead of adding each student, so anyone may join this way. */}
      {scope === "mine" ? (
        <Button label="Join a class with a code" variant="secondary" onPress={join} />
      ) : null}
    </View>
  );
}

function ClassList({
  organizationId,
  scope,
  canCreate,
  onCreate,
}: {
  organizationId: string;
  scope: ClassroomScope;
  canCreate: boolean;
  onCreate: () => void;
}) {
  const router = useRouter();
  const loadPage = useCallback(
    (cursor?: string) => listClassrooms(organizationId, { scope, cursor }),
    [organizationId, scope],
  );
  const classes = usePagedResource(loadPage);
  useRefreshOnFocus(classes.reload);
  useRefreshOnPull(classes);

  if (classes.error && !classes.items) {
    return <LoadFailed message={classes.error.message} onRetry={classes.reload} />;
  }
  if (!classes.items) return <LoadingNote label="Loading classes…" />;

  return (
    <View style={styles.list}>
      {classes.error ? (
        <LoadFailed message={classes.error.message} onRetry={classes.reload} />
      ) : null}
      {classes.items.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>{EMPTY[scope]}</Text>
          {canCreate && scope !== "archived" ? (
            <Button label="Create a class" onPress={onCreate} />
          ) : null}
        </View>
      ) : null}
      {classes.items.map((classroom) => (
        <ClassroomCard
          key={classroom.id}
          classroom={classroom}
          onPress={() => router.push(`/classrooms/${classroom.id}`)}
        />
      ))}
      {classes.moreError ? <ErrorNote message={classes.moreError} /> : null}
      {classes.hasMore ? (
        <Button
          label="Show more classes"
          variant="secondary"
          loading={classes.loadingMore}
          onPress={classes.showMore}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  list: { gap: 12 },
  empty: { gap: 12 },
  emptyText: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
});
