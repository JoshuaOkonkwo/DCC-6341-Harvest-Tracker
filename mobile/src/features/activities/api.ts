import { apiRequest } from "@/lib/api";

import type {
  Activity,
  ActivityStatus,
  ActivitySummary,
  LinkKind,
  Page,
  Participation,
  RequirementType,
} from "./types";

export type RequirementValues = {
  requirementType: RequirementType;
  metricName?: string;
  expectedUnit?: string;
  minimumCount: number;
  instructions?: string;
};

export type LinkValue = { kind: LinkKind; id: string } | null;

export type NewActivity = {
  title: string;
  instructions: string;
  dueAt: string;
  link: LinkValue;
  requirements: RequirementValues[];
  status: "draft" | "published";
};

// A field left out stays as it is. requirements replaces the whole list, and link null clears it.
export type ActivityChanges = {
  title?: string;
  instructions?: string;
  dueAt?: string;
  link?: LinkValue;
  requirements?: RequirementValues[];
  status?: ActivityStatus;
};

// Which part of a class's list: not yet due (with drafts, for those who see them), past due but
// still open, closed, or archived.
export type ActivityWhen = "upcoming" | "overdue" | "past" | "archived";

export function createActivity(classroomId: string, input: NewActivity) {
  return apiRequest<Activity>(`/classrooms/${classroomId}/activities`, {
    method: "POST",
    body: input,
  });
}

export function listActivities(
  classroomId: string,
  options: { when?: ActivityWhen; cursor?: string } = {},
) {
  return apiRequest<Page<ActivitySummary>>(`/classrooms/${classroomId}/activities`, {
    query: { when: options.when, cursor: options.cursor },
  });
}

export function getActivity(activityId: string) {
  return apiRequest<Activity>(`/activities/${activityId}`);
}

export function updateActivity(activityId: string, changes: ActivityChanges) {
  return apiRequest<Activity>(`/activities/${activityId}`, { method: "PATCH", body: changes });
}

// Only drafts can be deleted; a published activity is archived instead.
export function deleteActivity(activityId: string) {
  return apiRequest<void>(`/activities/${activityId}`, { method: "DELETE" });
}

// Who has submitted, for the class's educators and Managers.
export function getParticipation(activityId: string) {
  return apiRequest<Participation>(`/activities/${activityId}/participation`);
}
