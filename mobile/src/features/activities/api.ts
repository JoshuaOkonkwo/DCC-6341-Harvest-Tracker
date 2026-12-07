import type { PickedPhoto } from "@/features/plantings/photo-picker";
import { apiRequest } from "@/lib/api";
import { sendToStorage } from "@/lib/storage-upload";

import type {
  Activity,
  ActivityStatus,
  ActivitySummary,
  LinkKind,
  MySubmission,
  Page,
  Participation,
  RequirementType,
  Submission,
  SubmittedVersion,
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

// Students' work. See "Activity submissions" in docs/api.md.

// Starts a draft about one of the activity's plantings. A new version starts from the last one.
export function startSubmission(activityId: string, plantingId: string) {
  return apiRequest<Submission>(`/activities/${activityId}/submissions`, {
    method: "POST",
    body: { plantingId },
  });
}

// The signed-in student's standing and newest version.
export function getMySubmission(activityId: string) {
  return apiRequest<MySubmission>(`/activities/${activityId}/my-submission`);
}

// A student's handed-in versions, newest first, for the class's educators and Managers.
export function listStudentSubmissions(activityId: string, studentUserId: string) {
  return apiRequest<{ items: SubmittedVersion[] }>(
    `/activities/${activityId}/students/${studentUserId}/submissions`,
  );
}

export function getSubmission(submissionId: string) {
  return apiRequest<Submission>(`/submissions/${submissionId}`);
}

// observationIds replaces the whole list.
export function changeSubmission(
  submissionId: string,
  changes: { plantingId?: string; observationIds?: string[] },
) {
  return apiRequest<Submission>(`/submissions/${submissionId}`, {
    method: "PATCH",
    body: changes,
  });
}

export function discardSubmission(submissionId: string) {
  return apiRequest<void>(`/submissions/${submissionId}`, { method: "DELETE" });
}

export function submitSubmission(submissionId: string) {
  return apiRequest<Submission>(`/submissions/${submissionId}/submit`, { method: "POST" });
}

export function withdrawSubmission(submissionId: string) {
  return apiRequest<Submission>(`/submissions/${submissionId}/withdraw`, { method: "POST" });
}

// Turns the student's newest withdrawn version back into a draft, to change and hand in again.
export function reopenSubmission(submissionId: string) {
  return apiRequest<Submission>(`/submissions/${submissionId}/reopen`, { method: "POST" });
}

// Uploads a photo and attaches it to a draft: the API records it, the file goes to Storage, then the
// API checks it and attaches it.
export async function addEvidencePhoto(submissionId: string, photo: PickedPhoto) {
  const { storedFileId, uploadUrl } = await apiRequest<{ storedFileId: string; uploadUrl: string }>(
    `/submissions/${submissionId}/evidence-uploads`,
    {
      method: "POST",
      body: { filename: photo.filename, mediaType: photo.mediaType, byteSize: photo.byteSize },
    },
  );
  await sendToStorage(uploadUrl, photo);
  return apiRequest<Submission>(`/submissions/${submissionId}/evidence`, {
    method: "POST",
    body: { storedFileId },
  });
}

export function removeEvidencePhoto(submissionId: string, storedFileId: string) {
  return apiRequest<Submission>(`/submissions/${submissionId}/evidence/${storedFileId}`, {
    method: "DELETE",
  });
}
