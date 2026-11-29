import { useRouter } from "expo-router";
import { useCallback } from "react";

import { Card } from "@/components/ui/card";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { activityFlashKey, leaveFlash } from "@/hooks/use-flash";
import { useResource } from "@/hooks/use-resource";

import { getActivity, updateActivity } from "./api";
import { activityChangesFrom, fieldsFromActivity, type ActivityValues } from "./activity-form";
import { ActivityFormView } from "./activity-form-view";
import type { Activity } from "./types";

// Changes an activity. Only what changed is sent. Once a student has started it, its requirements
// and garden are shown but can't be changed.
export function EditActivityScreen({ activityId }: { activityId: string }) {
  const load = useCallback(() => getActivity(activityId), [activityId]);
  const activity = useResource(load);

  if (activity.error && !activity.data) {
    return (
      <Screen>
        <LoadFailed message={activity.error.message} onRetry={activity.reload} />
      </Screen>
    );
  }
  if (!activity.data) {
    return (
      <Screen>
        <LoadingNote label="Loading activity…" />
      </Screen>
    );
  }
  return <EditForm activity={activity.data} />;
}

function EditForm({ activity }: { activity: Activity }) {
  const router = useRouter();
  const locked = Boolean(activity.hasSubmissions);

  async function save(values: ActivityValues) {
    const changes = activityChangesFrom(activity, values);
    if (locked) {
      delete changes.link;
      delete changes.requirements;
    }
    if (Object.keys(changes).length > 0) {
      await updateActivity(activity.id, changes);
      leaveFlash(activityFlashKey(activity.id), "Changes saved.");
    }
    router.back();
  }

  return (
    <Screen>
      <Card>
        <ActivityFormView
          classroomId={activity.classroomId}
          initial={fieldsFromActivity(activity)}
          dueAtBefore={activity.dueAt}
          evidenceLocked={locked}
          buttons={[{ intent: "save", label: "Save changes" }]}
          onSubmit={save}
          onCancel={() => router.back()}
        />
      </Card>
    </Screen>
  );
}
