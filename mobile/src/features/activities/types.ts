// Shapes the API returns. See docs/api.md, Classroom activities.

import type { GrowthObservation } from "@/features/observations/types";

export type { Page } from "@/lib/api";

export type ActivityStatus = "draft" | "published" | "closed" | "archived";
export type RequirementType = "observation" | "measurement" | "photo";
export type LinkKind = "garden" | "bed" | "planting";

// What someone may do with an activity. The app hides the rest; the API checks each one itself.
export type ActivityAction =
  | "edit"
  | "publish"
  | "close"
  | "reopen"
  | "archive"
  | "unarchive"
  | "delete"
  | "view_participation";

export type Requirement = {
  id: string;
  requirementType: RequirementType;
  // Only for a measurement: what is measured, and the unit it's expected in, if any.
  metricName: string | null;
  expectedUnit: string | null;
  minimumCount: number;
  instructions: string | null;
};

// The garden, bed, or planting an activity is about, with the garden it's in. canView says whether
// the signed-in person can open it, since a class doesn't give anyone access to its gardens.
export type ActivityLink = {
  kind: LinkKind;
  gardenId: string;
  gardenName: string;
  gardenBedId: string | null;
  bedName: string | null;
  plantingId: string | null;
  cropName: string | null;
  variety: string | null;
  canView: boolean;
};

// An activity as the list returns it.
export type ActivitySummary = {
  id: string;
  classroomId: string;
  title: string;
  instructions: string;
  dueAt: string;
  status: ActivityStatus;
  publishedAt: string | null;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  link: ActivityLink | null;
  requirements: Requirement[];
  // Only in the list. For the class's educators and Managers: where its students stand, or null for
  // a draft. For a student of the class: where they stand, and whether they have a draft.
  participation?: ParticipationCounts | null;
  myStatus?: ParticipationStatus;
  hasDraft?: boolean;
};

// One activity, with what the signed-in person may do with it. hasSubmissions is only sent to the
// class's educators and Managers: once a student has started, requirements and the link are fixed.
export type Activity = ActivitySummary & {
  actions: ActivityAction[];
  hasSubmissions?: boolean;
};

export type ParticipationStatus = "submitted" | "late" | "missing" | "pending";

export type ParticipationCounts = Record<ParticipationStatus, number> & { students: number };

export type Participation = {
  activityId: string;
  dueAt: string;
  counts: ParticipationCounts;
  students: {
    userId: string;
    firstName: string;
    lastName: string;
    status: ParticipationStatus;
    submissionId: string | null;
    version: number | null;
    submittedAt: string | null;
  }[];
};

export type SubmissionStatus = "draft" | "submitted" | "withdrawn";

// What the student may do with a version of their work. Empty for educators.
export type SubmissionAction =
  "edit" | "submit" | "discard" | "withdraw" | "reopen" | "start_new_version";

// One version of a student's work on an activity (see "Activity submissions" in docs/api.md). The
// included observations, measurements, and photos are shown to the class's educators through it,
// even when they can't open the garden. Photo links expire.
export type Submission = {
  id: string;
  activityId: string;
  classroomId: string;
  version: number;
  status: SubmissionStatus;
  submittedAt: string | null;
  // null until it's handed in.
  late: boolean | null;
  createdAt: string;
  updatedAt: string;
  student: { userId: string; firstName: string; lastName: string };
  // null once the planting has been deleted.
  planting: {
    plantingId: string;
    cropName: string;
    variety: string | null;
    gardenBedId: string;
    bedName: string;
    gardenId: string;
    gardenName: string;
    canView: boolean;
  } | null;
  observations: GrowthObservationSummary[];
  evidence: {
    storedFileId: string;
    evidenceKind: "photo" | "document";
    caption: string | null;
    mediaType: string;
    createdAt: string;
    url: string | null;
  }[];
  // How far the version goes toward each of the activity's requirements.
  requirements: {
    requirementId: string;
    requirementType: RequirementType;
    metricName: string | null;
    expectedUnit: string | null;
    minimumCount: number;
    count: number;
    met: boolean;
  }[];
  actions: SubmissionAction[];
};

export type GrowthObservationSummary = Omit<GrowthObservation, "createdAt" | "updatedAt">;

// The student's own standing on an activity and their newest version, or null before they start.
export type MySubmission = { status: ParticipationStatus; submission: Submission | null };

// A version a student handed in, as an educator's list of their history shows it.
export type SubmittedVersion = {
  id: string;
  version: number;
  submittedAt: string | null;
  late: boolean | null;
};
