import { and, asc, desc, eq, gte, inArray, lt, or, sql } from "drizzle-orm";
import {
  activityRequirement,
  activitySubmission,
  classroomActivity,
  classroomMembership,
  garden,
  gardenBed,
  organizationMembership,
  planting,
  profile,
} from "../db/schema/index.js";
import type { Executor } from "./executor.js";
import { afterCursor, toPage, type PageCursor } from "./keysetPage.js";

export type ActivityStatus = "draft" | "published" | "closed" | "archived";
export type RequirementType = "observation" | "measurement" | "photo";

// The garden, bed, or planting an activity is about. At most one is set.
export type ActivityLinkColumns = {
  gardenId: string | null;
  gardenBedId: string | null;
  plantingId: string | null;
};

export type NewActivity = ActivityLinkColumns & {
  classroomId: string;
  title: string;
  instructions: string;
  dueAt: Date;
  status: ActivityStatus;
  publishedAt: Date | null;
  createdByUserId: string;
};

// A field left out stays as it is.
export type ActivityChanges = Partial<
  ActivityLinkColumns & {
    title: string;
    instructions: string;
    dueAt: Date;
    status: ActivityStatus;
    publishedAt: Date | null;
  }
>;

export type RequirementValues = {
  requirementType: RequirementType;
  metricName: string | null;
  expectedUnit: string | null;
  minimumCount: number;
  instructions: string | null;
};

export type Activity = typeof classroomActivity.$inferSelect;

export async function insertActivity(executor: Executor, values: NewActivity) {
  const [created] = await executor.insert(classroomActivity).values(values).returning();
  if (!created) throw new Error("Failed to create classroom activity");
  return created;
}

// lock "update" holds the activity until the transaction ends, so two changes to it, or a change
// and a student starting a submission, can't cross. Call it inside a transaction.
export async function findActivity(executor: Executor, activityId: string, lock?: "update") {
  const query = executor
    .select()
    .from(classroomActivity)
    .where(eq(classroomActivity.id, activityId));
  const [found] = lock ? await query.for(lock) : await query;
  return found;
}

export async function updateActivity(
  executor: Executor,
  activityId: string,
  changes: ActivityChanges,
) {
  const [updated] = await executor
    .update(classroomActivity)
    .set(changes)
    .where(eq(classroomActivity.id, activityId))
    .returning();
  return updated;
}

// Its requirements and submissions go with it (ON DELETE CASCADE).
export async function removeActivity(executor: Executor, activityId: string) {
  const removed = await executor
    .delete(classroomActivity)
    .where(eq(classroomActivity.id, activityId))
    .returning({ id: classroomActivity.id });
  return removed.length > 0;
}

// Which part of a class's activity list: still to come (and drafts, for those who see them), past
// due but still open, closed, or archived.
export type ActivityWhen = "upcoming" | "overdue" | "past" | "archived";

// A class's activities in one part of the list. Upcoming and archived ones come soonest due first;
// overdue and past ones most recently due first, so the newest stay at the top as they pile up. The
// page cursor holds the due date where other lists hold the creation time.
export async function listActivities(
  executor: Executor,
  options: {
    classroomId: string;
    when: ActivityWhen;
    includeDrafts: boolean;
    limit: number;
    after?: PageCursor;
  },
) {
  const { status, dueAt } = classroomActivity;
  const now = new Date();
  const which = {
    upcoming: or(
      options.includeDrafts ? eq(status, "draft") : undefined,
      and(eq(status, "published"), gte(dueAt, now)),
    ),
    overdue: and(eq(status, "published"), lt(dueAt, now)),
    past: eq(status, "closed"),
    archived: eq(status, "archived"),
  }[options.when];
  const direction = options.when === "overdue" || options.when === "past" ? "desc" : "asc";
  const order = direction === "asc" ? asc : desc;

  const rows = await executor
    .select({
      activity: classroomActivity,
      createdAtExact: sql<string>`${dueAt}::text`,
    })
    .from(classroomActivity)
    .where(
      and(
        eq(classroomActivity.classroomId, options.classroomId),
        which,
        afterCursor({ createdAt: dueAt, id: classroomActivity.id }, options.after, direction),
      ),
    )
    .orderBy(order(dueAt), order(classroomActivity.id))
    .limit(options.limit + 1);
  const page = toPage(rows, options.limit, (row) => row.activity.id);
  return { items: page.items.map((row) => row.activity), next: page.next };
}

// The requirements of each activity, in the order they were written.
export async function listRequirements(executor: Executor, activityIds: string[]) {
  const byActivity = new Map<string, (typeof activityRequirement.$inferSelect)[]>(
    activityIds.map((id) => [id, []]),
  );
  if (activityIds.length === 0) return byActivity;
  const rows = await executor
    .select()
    .from(activityRequirement)
    .where(inArray(activityRequirement.classroomActivityId, activityIds))
    .orderBy(asc(activityRequirement.position));
  for (const row of rows) byActivity.get(row.classroomActivityId)?.push(row);
  return byActivity;
}

// Swaps an activity's requirements for these, keeping their order.
export async function replaceRequirements(
  executor: Executor,
  activityId: string,
  requirements: RequirementValues[],
) {
  await executor
    .delete(activityRequirement)
    .where(eq(activityRequirement.classroomActivityId, activityId));
  if (requirements.length === 0) return;
  await executor.insert(activityRequirement).values(
    requirements.map((requirement, position) => ({
      ...requirement,
      classroomActivityId: activityId,
      position,
    })),
  );
}

// Names for the gardens, beds, and plantings these activities are about, so each can be shown
// without another request. A garden owns its beds and plantings, so each comes with its garden.
export async function describeLinks(executor: Executor, activities: ActivityLinkColumns[]) {
  const ids = (key: keyof ActivityLinkColumns) => [
    ...new Set(activities.flatMap((activity) => (activity[key] ? [activity[key]] : []))),
  ];
  const gardenIds = ids("gardenId");
  const bedIds = ids("gardenBedId");
  const plantingIds = ids("plantingId");

  const gardenColumns = {
    gardenId: garden.id,
    gardenName: garden.name,
    ownerUserId: garden.ownerUserId,
    organizationId: garden.organizationId,
    isPublic: garden.isPublic,
  };
  const [gardens, beds, plantings] = await Promise.all([
    gardenIds.length === 0
      ? []
      : executor.select(gardenColumns).from(garden).where(inArray(garden.id, gardenIds)),
    bedIds.length === 0
      ? []
      : executor
          .select({ ...gardenColumns, gardenBedId: gardenBed.id, bedName: gardenBed.name })
          .from(gardenBed)
          .innerJoin(garden, eq(garden.id, gardenBed.gardenId))
          .where(inArray(gardenBed.id, bedIds)),
    plantingIds.length === 0
      ? []
      : executor
          .select({
            ...gardenColumns,
            gardenBedId: gardenBed.id,
            bedName: gardenBed.name,
            plantingId: planting.id,
            cropName: planting.cropName,
            variety: planting.variety,
          })
          .from(planting)
          .innerJoin(gardenBed, eq(gardenBed.id, planting.gardenBedId))
          .innerJoin(garden, eq(garden.id, gardenBed.gardenId))
          .where(inArray(planting.id, plantingIds)),
  ]);
  return {
    gardens: new Map(gardens.map((row) => [row.gardenId, row])),
    beds: new Map(beds.map((row) => [row.gardenBedId, row])),
    plantings: new Map(plantings.map((row) => [row.plantingId, row])),
  };
}

export type LinkDescriptions = Awaited<ReturnType<typeof describeLinks>>;

// Whether any student has started work on the activity, which fixes its requirements and link.
export async function hasSubmissions(executor: Executor, activityId: string) {
  const [row] = await executor
    .select({ id: activitySubmission.id })
    .from(activitySubmission)
    .where(eq(activitySubmission.classroomActivityId, activityId))
    .limit(1);
  return Boolean(row);
}

// The class's students whose organization membership is active, by name. Students who left the
// class or the organization aren't included, so their work never shows in another class's progress.
export async function listStudentsOfClassroom(executor: Executor, classroomId: string) {
  return executor
    .select({
      userId: organizationMembership.userId,
      firstName: profile.firstName,
      lastName: profile.lastName,
    })
    .from(classroomMembership)
    .innerJoin(
      organizationMembership,
      eq(organizationMembership.id, classroomMembership.organizationMembershipId),
    )
    .innerJoin(profile, eq(profile.id, organizationMembership.userId))
    .where(
      and(
        eq(classroomMembership.classroomId, classroomId),
        eq(classroomMembership.role, "student"),
        eq(organizationMembership.status, "active"),
      ),
    )
    .orderBy(asc(profile.lastName), asc(profile.firstName), asc(organizationMembership.userId));
}

// For each of these students, their latest submitted version of the activity, if any. Drafts and
// withdrawn versions don't count.
export async function findLatestSubmissions(
  executor: Executor,
  activityId: string,
  studentUserIds: string[],
) {
  if (studentUserIds.length === 0) return new Map<string, LatestSubmission>();
  const rows = await executor
    .selectDistinctOn([activitySubmission.studentUserId], {
      id: activitySubmission.id,
      studentUserId: activitySubmission.studentUserId,
      version: activitySubmission.version,
      submittedAt: activitySubmission.submittedAt,
    })
    .from(activitySubmission)
    .where(
      and(
        eq(activitySubmission.classroomActivityId, activityId),
        eq(activitySubmission.status, "submitted"),
        inArray(activitySubmission.studentUserId, studentUserIds),
      ),
    )
    .orderBy(activitySubmission.studentUserId, sql`${activitySubmission.version} desc`);
  return new Map(rows.map((row) => [row.studentUserId, row]));
}

export type LatestSubmission = {
  id: string;
  studentUserId: string;
  version: number;
  submittedAt: Date | null;
};
