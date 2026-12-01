import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { OptionPicker } from "@/components/ui/option-picker";
import { useRefreshOnPull } from "@/components/ui/pull-to-refresh";
import { Screen } from "@/components/ui/screen";
import { SectionHeader } from "@/components/ui/section-header";
import { SuccessNote } from "@/components/ui/success-note";
import { Palette } from "@/constants/palette";
import { activitiesFlashKey, useFlash } from "@/hooks/use-flash";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useResource } from "@/hooks/use-resource";
import { getClassroom } from "@/features/classrooms/api";
import type { Classroom } from "@/features/classrooms/types";

import { listActivities, type ActivityScope } from "./api";
import { ActivityCard } from "./activity-card";

// A class's activities, soonest due first. Its educators and Managers see drafts too, can show
// the archived ones, and can create one while the class is active. Students see the activities
// that have been published.
export function ActivitiesScreen({ classroomId }: { classroomId: string }) {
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
        <LoadingNote label="Loading activities…" />
      </Screen>
    );
  }

  return (
    <Screen refresh={[classroom]}>
      <ActivitiesSection classroom={classroom.data} />
    </Screen>
  );
}

// The activities part of a class, as its own page shows it and as this page does.
export function ActivitiesSection({ classroom }: { classroom: Classroom }) {
  const router = useRouter();
  const [scope, setScope] = useState<ActivityScope>("current");
  const flash = useFlash(activitiesFlashKey(classroom.id));
  const manages = classroom.actions.includes("manage_activities");
  const canCreate = manages && classroom.status === "active";
  const create = () => router.push(`/classrooms/${classroom.id}/activities/new`);

  return (
    <>
      {flash.message ? <SuccessNote message={flash.message} /> : null}
      <SectionHeader
        title="Activities"
        action={
          canCreate
            ? { label: "New", accessibilityLabel: "Create activity", onPress: create }
            : undefined
        }
      />
      {manages ? (
        <OptionPicker
          label="Show"
          value={scope}
          onChange={setScope}
          options={[
            { value: "current", label: "Current" },
            { value: "archived", label: "Archived" },
          ]}
        />
      ) : null}
      {/* Keyed by scope, so switching starts a fresh list instead of briefly showing the other. */}
      <ActivityList
        key={scope}
        classroomId={classroom.id}
        scope={scope}
        empty={
          scope === "archived"
            ? "No activities have been archived."
            : manages
              ? "No activities yet. Create one to give students something to do in the garden."
              : "No activities yet. They'll appear here once your educators publish them."
        }
        onCreate={canCreate && scope === "current" ? create : undefined}
      />
    </>
  );
}

function ActivityList({
  classroomId,
  scope,
  empty,
  onCreate,
}: {
  classroomId: string;
  scope: ActivityScope;
  empty: string;
  onCreate?: () => void;
}) {
  const router = useRouter();
  const loadPage = useCallback(
    (cursor?: string) => listActivities(classroomId, { scope, cursor }),
    [classroomId, scope],
  );
  const activities = usePagedResource(loadPage);
  useRefreshOnFocus(activities.reload);
  useRefreshOnPull(activities);

  if (activities.error && !activities.items) {
    return <LoadFailed message={activities.error.message} onRetry={activities.reload} />;
  }
  if (!activities.items) return <LoadingNote label="Loading activities…" />;

  return (
    <View style={styles.list}>
      {activities.error ? (
        <LoadFailed message={activities.error.message} onRetry={activities.reload} />
      ) : null}
      {activities.items.length === 0 ? (
        <View style={styles.list}>
          <Text style={styles.empty}>{empty}</Text>
          {onCreate ? <Button label="Create an activity" onPress={onCreate} /> : null}
        </View>
      ) : null}
      {activities.items.map((activity) => (
        <ActivityCard
          key={activity.id}
          activity={activity}
          onPress={() => router.push(`/activities/${activity.id}`)}
        />
      ))}
      {activities.moreError ? <ErrorNote message={activities.moreError} /> : null}
      {activities.hasMore ? (
        <Button
          label="Show more activities"
          variant="secondary"
          loading={activities.loadingMore}
          onPress={activities.showMore}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  empty: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
});
