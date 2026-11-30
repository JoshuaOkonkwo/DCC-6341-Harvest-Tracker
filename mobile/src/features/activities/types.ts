// Shapes the API returns. See docs/api.md, Classroom activities.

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
};

// One activity, with what the signed-in person may do with it. hasSubmissions is only sent to the
// class's educators and Managers: once a student has started, requirements and the link are fixed.
export type Activity = ActivitySummary & {
  actions: ActivityAction[];
  hasSubmissions?: boolean;
};

export type ParticipationStatus = "submitted" | "late" | "missing" | "pending";

export type Participation = {
  activityId: string;
  dueAt: string;
  counts: Record<ParticipationStatus, number> & { students: number };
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
