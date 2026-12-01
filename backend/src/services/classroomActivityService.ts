import { httpError } from "../lib/httpError.js";
import {
  describeLinks,
  findActivity,
  findLatestSubmissions,
  hasSubmissions,
  insertActivity,
  listActivities,
  listRequirements,
  listStudentsOfClassroom,
  removeActivity,
  replaceRequirements,
  updateActivity,
  type Activity,
  type ActivityChanges,
  type ActivityLinkColumns,
  type ActivityStatus,
  type LinkDescriptions,
  type RequirementValues,
} from "../repositories/classroomActivityRepository.js";
import {
  findDraftActivityIds,
  findLatestSubmissionsOfActivities,
} from "../repositories/activitySubmissionRepository.js";
import { listClassroomGardens } from "../repositories/classroomRepository.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import { findGardenBed } from "../repositories/gardenBedRepository.js";
import type { PageCursor } from "../repositories/keysetPage.js";
import { findPlantingWithGarden } from "../repositories/plantingRepository.js";
import { requireClassroom } from "./classroomService.js";
import { capabilitiesOnGarden } from "./gardenAccess.js";

// Activities an educator sets a class, each going to every student in it. They can be about one of
// the class's gardens, or a bed or planting in one, and say what evidence a student must submit.
// See docs/api.md, Classroom activities.

const ACTIVITY_NOT_FOUND = "Activity not found.";
const MANAGE_DENIED = "Only this class's educators and Managers can change its activities.";
const ARCHIVED_CLASS = "This class is archived. Bring it back to change its activities.";

// Phones' clocks can run a few minutes behind, so a due date just now still counts as to come.
const CLOCK_SLACK_MS = 5 * 60 * 1000;

// Where an activity can go from each status. A published activity can't go back to draft, because
// students have seen it. Archiving hides it from students; bringing it back leaves it closed.
const NEXT_STATUSES: Record<ActivityStatus, ActivityStatus[]> = {
  draft: ["published"],
  published: ["closed", "archived"],
  closed: ["published", "archived"],
  archived: ["closed"],
};

// Students and other teachers only see activities that have been published and not archived.
const VISIBLE_TO_STUDENTS: ActivityStatus[] = ["published", "closed"];

export type ActivityAction =
  | "edit"
  | "publish"
  | "close"
  | "reopen"
  | "archive"
  | "unarchive"
  | "delete"
  | "view_participation";

export type ActivityLinkInput = { kind: "garden" | "bed" | "planting"; id: string };

export type RequirementInput = {
  requirementType: RequirementValues["requirementType"];
  metricName?: string;
  expectedUnit?: string;
  minimumCount: number;
  instructions?: string;
};

export type NewActivityInput = {
  title: string;
  instructions: string;
  dueAt: string;
  link?: ActivityLinkInput | null;
  requirements: RequirementInput[];
  status?: "draft" | "published";
};

export type ActivityChangesInput = {
  title?: string;
  instructions?: string;
  dueAt?: string;
  link?: ActivityLinkInput | null;
  requirements?: RequirementInput[];
  status?: ActivityStatus;
};

export type ClassroomContext = Awaited<ReturnType<typeof requireClassroom>>;

type Requirement = {
  id: string;
  requirementType: RequirementValues["requirementType"];
  metricName: string | null;
  expectedUnit: string | null;
  minimumCount: number;
  instructions: string | null;
};

// Whether the caller runs the class's activities: its educators who can still teach, and
// Managers. They are the same people who may change the class itself.
export function managesActivities(context: ClassroomContext) {
  return context.actions.includes("manage_activities");
}

// The class must be one the caller can see, and the activity one they may see in it. Anyone else
// is told it doesn't exist, whether or not it does.
export async function requireActivity(
  tx: Executor,
  activityId: string,
  userId: string,
  lock?: "update",
) {
  const activity = await findActivity(tx, activityId, lock);
  if (!activity) throw httpError(404, ACTIVITY_NOT_FOUND);
  const context = await requireClassroom(tx, activity.classroomId, userId).catch(
    (error: { status?: number }) => {
      throw error.status === 404 ? httpError(404, ACTIVITY_NOT_FOUND) : error;
    },
  );
  const manages = managesActivities(context);
  if (!manages && !VISIBLE_TO_STUDENTS.includes(activity.status)) {
    throw httpError(404, ACTIVITY_NOT_FOUND);
  }
  return { activity, context, manages };
}

function actionsFor(activity: Activity, context: ClassroomContext): ActivityAction[] {
  if (!managesActivities(context)) return [];
  const actions: ActivityAction[] = [];
  if (activity.status !== "draft") actions.push("view_participation");
  if (context.classroom.status === "archived") return actions;
  if (activity.status === "draft") actions.push("edit", "publish", "delete");
  if (activity.status === "published") actions.push("edit", "close", "archive");
  if (activity.status === "closed") actions.push("edit", "reopen", "archive");
  if (activity.status === "archived") actions.push("unarchive");
  return actions;
}

function linkColumnsOf(link: ActivityLinkInput | null | undefined): ActivityLinkColumns {
  return {
    gardenId: link?.kind === "garden" ? link.id : null,
    gardenBedId: link?.kind === "bed" ? link.id : null,
    plantingId: link?.kind === "planting" ? link.id : null,
  };
}

const LINK_NOT_IN_CLASS: Record<ActivityLinkInput["kind"], string> = {
  garden: "That garden isn't one of this class's gardens.",
  bed: "That bed isn't in one of this class's gardens.",
  planting: "That planting isn't in one of this class's gardens.",
};

// An activity can only be about a garden the class uses, or a bed or planting in one, and only one
// the caller can see. Everything else gets the same answer, so it reveals nothing about gardens the
// caller can't see.
async function checkLink(
  tx: Executor,
  classroomId: string,
  userId: string,
  link: ActivityLinkInput,
) {
  let gardenId: string | undefined;
  if (link.kind === "garden") gardenId = link.id;
  else if (link.kind === "bed") gardenId = (await findGardenBed(tx, link.id))?.gardenId;
  else gardenId = (await findPlantingWithGarden(tx, link.id))?.gardenId;

  const classGardens = await listClassroomGardens(tx, classroomId);
  const target = classGardens.find((garden) => garden.id === gardenId);
  const visible = target && (await capabilitiesOnGarden(tx, target, userId)).includes("view");
  if (!visible) throw httpError(404, LINK_NOT_IN_CLASS[link.kind]);
}

function requirementValuesOf(input: RequirementInput[]): RequirementValues[] {
  return input.map((requirement) => ({
    requirementType: requirement.requirementType,
    metricName:
      requirement.requirementType === "measurement" ? (requirement.metricName ?? null) : null,
    expectedUnit:
      requirement.requirementType === "measurement" ? (requirement.expectedUnit ?? null) : null,
    minimumCount: requirement.minimumCount,
    instructions: requirement.instructions ?? null,
  }));
}

function isPast(time: Date, now: number) {
  return time.getTime() < now - CLOCK_SLACK_MS;
}

// A due date being set must still be to come.
function checkDueAt(dueAt: Date) {
  if (isPast(dueAt, Date.now())) {
    throw httpError(400, "Invalid activity details: dueAt: Choose a due date that hasn't passed");
  }
}

// What publishing needs: something for students to do, and time to do it.
function checkPublishable(dueAt: Date, requirementCount: number) {
  if (requirementCount === 0) {
    throw httpError(409, "Add at least one requirement before publishing.");
  }
  if (isPast(dueAt, Date.now())) {
    throw httpError(409, "The due date has passed. Choose a later one before publishing.");
  }
}

// How the activity's garden, bed, or planting is shown: its name and the garden it's in, and
// whether the caller can open it. Null when it isn't about one, or the one it was about is gone.
async function linkOf(
  tx: Executor,
  activity: ActivityLinkColumns,
  links: LinkDescriptions,
  userId: string,
  viewable: Map<string, boolean>,
) {
  const crop = activity.plantingId ? links.plantings.get(activity.plantingId) : undefined;
  const bed = crop ?? (activity.gardenBedId ? links.beds.get(activity.gardenBedId) : undefined);
  const found = bed ?? (activity.gardenId ? links.gardens.get(activity.gardenId) : undefined);
  if (!found) return null;

  let canView = viewable.get(found.gardenId);
  if (canView === undefined) {
    const target = {
      id: found.gardenId,
      ownerUserId: found.ownerUserId,
      organizationId: found.organizationId,
      isPublic: found.isPublic,
    };
    canView = (await capabilitiesOnGarden(tx, target, userId)).includes("view");
    viewable.set(found.gardenId, canView);
  }

  return {
    kind: crop ? "planting" : bed ? "bed" : "garden",
    gardenId: found.gardenId,
    gardenName: found.gardenName,
    gardenBedId: bed?.gardenBedId ?? null,
    bedName: bed?.bedName ?? null,
    plantingId: crop?.plantingId ?? null,
    cropName: crop?.cropName ?? null,
    variety: crop?.variety ?? null,
    canView,
  };
}

function publicRequirement(row: Requirement): Requirement {
  return {
    id: row.id,
    requirementType: row.requirementType,
    metricName: row.metricName,
    expectedUnit: row.expectedUnit,
    minimumCount: row.minimumCount,
    instructions: row.instructions,
  };
}

// Activities as the API returns them, with their requirements and what they're about.
async function describeActivities(tx: Executor, activities: Activity[], userId: string) {
  const [requirements, links] = await Promise.all([
    listRequirements(
      tx,
      activities.map((activity) => activity.id),
    ),
    describeLinks(tx, activities),
  ]);
  const viewable = new Map<string, boolean>();
  const described = [];
  for (const activity of activities) {
    described.push({
      id: activity.id,
      classroomId: activity.classroomId,
      title: activity.title,
      instructions: activity.instructions,
      dueAt: activity.dueAt,
      status: activity.status,
      publishedAt: activity.publishedAt,
      createdByUserId: activity.createdByUserId,
      createdAt: activity.createdAt,
      updatedAt: activity.updatedAt,
      link: await linkOf(tx, activity, links, userId, viewable),
      requirements: (requirements.get(activity.id) ?? []).map(publicRequirement),
    });
  }
  return described;
}

// One activity, with what the caller may do with it. Its educators also learn whether students
// have started it, which fixes its requirements and link.
async function describeOne(
  tx: Executor,
  activity: Activity,
  context: ClassroomContext,
  userId: string,
) {
  const [described] = await describeActivities(tx, [activity], userId);
  if (!described) throw new Error("Failed to describe classroom activity");
  const manages = managesActivities(context);
  return {
    ...described,
    actions: actionsFor(activity, context),
    ...(manages ? { hasSubmissions: await hasSubmissions(tx, activity.id) } : {}),
  };
}

function requireManager(context: ClassroomContext, denied = MANAGE_DENIED) {
  if (!managesActivities(context)) throw httpError(403, denied);
  if (context.classroom.status === "archived") throw httpError(409, ARCHIVED_CLASS);
}

// Educators and Managers create activities in an active class. One starts as a draft unless it is
// published straight away.
export async function createActivity(userId: string, classroomId: string, input: NewActivityInput) {
  return inTransaction(async (tx) => {
    const context = await requireClassroom(tx, classroomId, userId);
    requireManager(context, "Only this class's educators and Managers can create activities.");
    const dueAt = new Date(input.dueAt);
    checkDueAt(dueAt);
    if (input.link) await checkLink(tx, classroomId, userId, input.link);
    const status = input.status ?? "draft";
    if (status === "published") checkPublishable(dueAt, input.requirements.length);

    const created = await insertActivity(tx, {
      classroomId,
      title: input.title,
      instructions: input.instructions,
      dueAt,
      status,
      publishedAt: status === "published" ? new Date() : null,
      createdByUserId: userId,
      ...linkColumnsOf(input.link),
    });
    await replaceRequirements(tx, created.id, requirementValuesOf(input.requirements));
    return describeOne(tx, created, context, userId);
  });
}

export type ActivityScope = "current" | "archived";

// The class's activities, soonest due first. Its educators and Managers see drafts too, and can
// ask for archived ones. Everyone else who can see the class sees the published and closed ones.
export async function listActivitiesOfClassroom(
  userId: string,
  classroomId: string,
  page: { scope: ActivityScope; limit: number; after?: PageCursor },
) {
  return inTransaction(async (tx) => {
    const context = await requireClassroom(tx, classroomId, userId);
    const manages = managesActivities(context);
    if (page.scope === "archived" && !manages) {
      throw httpError(403, "Only this class's educators and Managers see archived activities.");
    }
    const statuses: ActivityStatus[] =
      page.scope === "archived"
        ? ["archived"]
        : manages
          ? ["draft", "published", "closed"]
          : VISIBLE_TO_STUDENTS;
    const { items, next } = await listActivities(tx, {
      classroomId,
      statuses,
      limit: page.limit,
      after: page.after,
    });
    const described = await describeActivities(tx, items, userId);
    const progress = manages
      ? await classProgress(tx, classroomId, items)
      : context.role === "student"
        ? await studentProgress(tx, userId, items)
        : undefined;
    return {
      items: described.map((activity) => ({ ...activity, ...progress?.get(activity.id) })),
      next,
    };
  });
}

type ParticipationCounts = Record<ParticipationStatus, number> & { students: number };

// For the class's educators and Managers: how many of the class's current students stand at each
// status on each listed activity. Drafts haven't gone to students, so they have none.
async function classProgress(tx: Executor, classroomId: string, activities: Activity[]) {
  const handedOut = activities.filter((activity) => activity.status !== "draft");
  const students = await listStudentsOfClassroom(tx, classroomId);
  const latest = await findLatestSubmissionsOfActivities(
    tx,
    handedOut.map((activity) => activity.id),
    students.map((student) => student.userId),
  );
  const now = Date.now();
  const byActivity = new Map<string, { participation: ParticipationCounts | null }>();
  for (const activity of activities) {
    if (activity.status === "draft") {
      byActivity.set(activity.id, { participation: null });
      continue;
    }
    const submitted = latest.get(activity.id);
    const counts: ParticipationCounts = {
      students: students.length,
      submitted: 0,
      late: 0,
      missing: 0,
      pending: 0,
    };
    for (const student of students) {
      const submittedAt = submitted?.get(student.userId)?.submittedAt;
      counts[participationStatusOf(submittedAt, activity.dueAt, now)] += 1;
    }
    byActivity.set(activity.id, { participation: counts });
  }
  return byActivity;
}

// For a student: where they stand on each listed activity, and whether they have a draft of it.
async function studentProgress(tx: Executor, userId: string, activities: Activity[]) {
  const ids = activities.map((activity) => activity.id);
  const [latest, drafts] = await Promise.all([
    findLatestSubmissionsOfActivities(tx, ids, [userId]),
    findDraftActivityIds(tx, ids, userId),
  ]);
  const now = Date.now();
  return new Map(
    activities.map((activity) => [
      activity.id,
      {
        myStatus: participationStatusOf(
          latest.get(activity.id)?.get(userId)?.submittedAt,
          activity.dueAt,
          now,
        ),
        hasDraft: drafts.has(activity.id),
      },
    ]),
  );
}

export async function getActivity(userId: string, activityId: string) {
  return inTransaction(async (tx) => {
    const { activity, context } = await requireActivity(tx, activityId, userId);
    return describeOne(tx, activity, context, userId);
  });
}

// Changes an activity's details, requirements, or link, and moves it between draft, published,
// closed, and archived. Requirements and the link are fixed once a student has started on it, so
// work already begun is never judged against different rules. An archived activity must be
// brought back before anything else about it changes.
export async function changeActivity(
  userId: string,
  activityId: string,
  input: ActivityChangesInput,
) {
  return inTransaction(async (tx) => {
    const { activity, context } = await requireActivity(tx, activityId, userId, "update");
    requireManager(context);

    const { status, link, requirements, dueAt: dueText, ...details } = input;
    const editsSomething = Object.keys(details).length > 0 || dueText !== undefined;
    const editsEvidence = link !== undefined || requirements !== undefined;
    if (activity.status === "archived" && (editsSomething || editsEvidence)) {
      throw httpError(409, "Bring the activity back before changing it.");
    }
    if (editsEvidence && (await hasSubmissions(tx, activityId))) {
      throw httpError(
        409,
        "Students have started this activity, so its requirements and linked garden can't change.",
      );
    }

    const changes: ActivityChanges = { ...details };
    if (dueText !== undefined) {
      changes.dueAt = new Date(dueText);
      checkDueAt(changes.dueAt);
    }
    if (link !== undefined) {
      if (link) await checkLink(tx, activity.classroomId, userId, link);
      Object.assign(changes, linkColumnsOf(link));
    }
    if (requirements !== undefined) {
      await replaceRequirements(tx, activityId, requirementValuesOf(requirements));
    }

    if (status !== undefined && status !== activity.status) {
      if (!NEXT_STATUSES[activity.status].includes(status)) {
        throw httpError(409, `A ${activity.status} activity can't be made ${status}.`);
      }
      if (status === "published" && activity.status === "draft") {
        const count =
          requirements?.length ??
          (await listRequirements(tx, [activityId])).get(activityId)?.length;
        checkPublishable(changes.dueAt ?? activity.dueAt, count ?? 0);
        changes.publishedAt = new Date();
      }
      changes.status = status;
    }

    const updated =
      Object.keys(changes).length > 0 ? await updateActivity(tx, activityId, changes) : activity;
    if (!updated) throw httpError(404, ACTIVITY_NOT_FOUND);
    return describeOne(tx, updated, context, userId);
  });
}

// Only drafts can be deleted: once published, students may have work on an activity, so it is
// closed or archived instead.
export async function deleteActivity(userId: string, activityId: string) {
  return inTransaction(async (tx) => {
    const { activity, context } = await requireActivity(tx, activityId, userId, "update");
    requireManager(context);
    if (activity.status !== "draft") {
      throw httpError(409, "Only drafts can be deleted. Archive the activity instead.");
    }
    await removeActivity(tx, activityId);
  });
}

export type ParticipationStatus = "submitted" | "late" | "missing" | "pending";

// Where a student stands from their latest submitted version: on time, late, missing once the due
// date has passed, or pending before then. Work handed in exactly at the due date is on time.
export function participationStatusOf(
  submittedAt: Date | null | undefined,
  dueAt: Date,
  now: number,
): ParticipationStatus {
  if (submittedAt) return submittedAt > dueAt ? "late" : "submitted";
  return dueAt.getTime() < now ? "missing" : "pending";
}

// Where each student of the class stands on a published activity, from the activity's due date and
// their latest submitted version: submitted on time, late, missing once the due date has passed,
// or pending before then. Only the class's current students appear, and only to its educators and
// Managers.
export async function getActivityParticipation(userId: string, activityId: string) {
  return inTransaction(async (tx) => {
    const { activity, context } = await requireActivity(tx, activityId, userId);
    if (!managesActivities(context)) {
      throw httpError(403, "Only this class's educators and Managers can see who has submitted.");
    }
    if (activity.status === "draft") {
      throw httpError(409, "Publish the activity to follow who has submitted.");
    }

    const students = await listStudentsOfClassroom(tx, activity.classroomId);
    const latest = await findLatestSubmissions(
      tx,
      activityId,
      students.map((student) => student.userId),
    );
    const now = Date.now();
    const counts: Record<ParticipationStatus, number> = {
      submitted: 0,
      late: 0,
      missing: 0,
      pending: 0,
    };
    const rows = students.map((student) => {
      const submission = latest.get(student.userId);
      const submittedAt = submission?.submittedAt ?? null;
      const status = participationStatusOf(submittedAt, activity.dueAt, now);
      counts[status] += 1;
      return {
        userId: student.userId,
        firstName: student.firstName,
        lastName: student.lastName,
        status,
        submissionId: submission?.id ?? null,
        version: submission?.version ?? null,
        submittedAt,
      };
    });

    return {
      activityId,
      dueAt: activity.dueAt,
      counts: { students: students.length, ...counts },
      students: rows,
    };
  });
}
