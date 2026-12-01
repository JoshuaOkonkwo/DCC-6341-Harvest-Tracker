import { useRouter } from "expo-router";
import { Ionicons } from "@react-native-vector-icons/ionicons";
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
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

import { listActivities, type ActivityWhen } from "./api";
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

// The activities part of a class, as its own page shows it and as this page does: what's overdue,
// then what's coming up, then the closed ones folded away, like Canvas's Assignments page. Its
// educators and Managers also see drafts (with the upcoming ones) and can unfold the archived ones.
export function ActivitiesSection({ classroom }: { classroom: Classroom }) {
  const router = useRouter();
  const flash = useFlash(activitiesFlashKey(classroom.id));
  const manages = classroom.actions.includes("manage_activities");
  const canCreate = manages && classroom.status === "active";
  const create = () => router.push(`/classrooms/${classroom.id}/activities/new`);
  const group = { classroomId: classroom.id };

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
      <ActivityGroup {...group} when="overdue" title="Overdue" hideWhenEmpty />
      <ActivityGroup
        {...group}
        when="upcoming"
        title="Upcoming"
        empty={
          manages
            ? "Nothing coming up. Create an activity to give students something to do in the garden."
            : "Nothing coming up. New activities appear here once your educators publish them."
        }
        onCreate={canCreate ? create : undefined}
      />
      <ActivityGroup {...group} when="past" title="Closed" folded empty="No closed activities." />
      {manages ? (
        <ActivityGroup
          {...group}
          when="archived"
          title="Archived"
          folded
          empty="No activities have been archived."
        />
      ) : null}
    </>
  );
}

type ActivityGroupProps = {
  classroomId: string;
  when: ActivityWhen;
  title: string;
  // Starts closed, and loads only once opened.
  folded?: boolean;
  // Left out altogether once it's known to be empty, rather than saying so.
  hideWhenEmpty?: boolean;
  empty?: string;
  onCreate?: () => void;
};

// One part of the list under a heading that folds it away or opens it again.
function ActivityGroup({
  classroomId,
  when,
  title,
  folded,
  hideWhenEmpty,
  empty,
  onCreate,
}: ActivityGroupProps) {
  const [open, setOpen] = useState(!folded);
  const [isEmpty, setIsEmpty] = useState(false);
  if (hideWhenEmpty && isEmpty) return null;

  return (
    <View style={styles.group}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: open }}
        hitSlop={8}
        onPress={() => setOpen((value) => !value)}
        style={({ pressed }) => [styles.heading, pressed && styles.pressed]}
      >
        <Text style={styles.headingText}>{title}</Text>
        <Ionicons
          name={open ? "chevron-up" : "chevron-down"}
          size={18}
          color={Palette.secondaryText}
        />
      </Pressable>
      {open ? (
        <ActivityList
          classroomId={classroomId}
          when={when}
          empty={empty}
          onCreate={onCreate}
          onLoaded={(count) => setIsEmpty(count === 0)}
        />
      ) : null}
    </View>
  );
}

function ActivityList({
  classroomId,
  when,
  empty,
  onCreate,
  onLoaded,
}: {
  classroomId: string;
  when: ActivityWhen;
  empty?: string;
  onCreate?: () => void;
  onLoaded: (count: number) => void;
}) {
  const router = useRouter();
  const loadPage = useCallback(
    (cursor?: string) => listActivities(classroomId, { when, cursor }),
    [classroomId, when],
  );
  const activities = usePagedResource(loadPage);
  useRefreshOnFocus(activities.reload);
  useRefreshOnPull(activities);
  const count = activities.items?.length;
  useEffect(() => {
    if (count !== undefined) onLoaded(count);
  }, [count, onLoaded]);

  if (activities.error && !activities.items) {
    return <LoadFailed message={activities.error.message} onRetry={activities.reload} />;
  }
  if (!activities.items) return <LoadingNote label="Loading activities…" />;

  return (
    <View style={styles.list}>
      {activities.error ? (
        <LoadFailed message={activities.error.message} onRetry={activities.reload} />
      ) : null}
      {activities.items.length === 0 && empty ? (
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
  group: { gap: 10 },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 36,
  },
  headingText: { color: Palette.forest, fontSize: 14, fontWeight: "700" },
  pressed: { opacity: 0.6 },
  list: { gap: 12 },
  empty: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
});
