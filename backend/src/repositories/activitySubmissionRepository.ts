import { and, asc, count, desc, eq, getTableColumns, inArray, sql } from "drizzle-orm";
import {
  activitySubmission,
  growthObservation,
  profile,
  storedFile,
  submissionEvidence,
  submissionObservation,
} from "../db/schema/index.js";
import type { Executor } from "./executor.js";

export type SubmissionStatus = "draft" | "submitted" | "withdrawn";
export type Submission = typeof activitySubmission.$inferSelect;

export type NewSubmission = {
  classroomActivityId: string;
  studentUserId: string;
  version: number;
  plantingId: string;
};

export type SubmissionChanges = Partial<{
  plantingId: string | null;
  status: SubmissionStatus;
  submittedAt: Date | null;
}>;

// lock "update" holds the version until the transaction ends, so two changes to it can't cross.
export async function findSubmission(executor: Executor, submissionId: string, lock?: "update") {
  const query = executor
    .select()
    .from(activitySubmission)
    .where(eq(activitySubmission.id, submissionId));
  const [found] = lock ? await query.for(lock) : await query;
  return found;
}

// A student's newest version of an activity, whatever its status. A draft is always the newest,
// since a student starts one only after their last version.
export async function findNewestVersion(
  executor: Executor,
  activityId: string,
  studentUserId: string,
) {
  const [found] = await executor
    .select()
    .from(activitySubmission)
    .where(
      and(
        eq(activitySubmission.classroomActivityId, activityId),
        eq(activitySubmission.studentUserId, studentUserId),
      ),
    )
    .orderBy(desc(activitySubmission.version))
    .limit(1);
  return found;
}

export async function insertSubmission(executor: Executor, values: NewSubmission) {
  const [created] = await executor
    .insert(activitySubmission)
    .values({ ...values, status: "draft" })
    .returning();
  if (!created) throw new Error("Failed to create activity submission");
  return created;
}

export async function updateSubmission(
  executor: Executor,
  submissionId: string,
  changes: SubmissionChanges,
) {
  const [updated] = await executor
    .update(activitySubmission)
    .set(changes)
    .where(eq(activitySubmission.id, submissionId))
    .returning();
  return updated;
}

// Its observation links and evidence rows go with it (ON DELETE CASCADE). The files stay, for the
// caller to remove once no other version has them.
export async function removeSubmission(executor: Executor, submissionId: string) {
  await executor.delete(activitySubmission).where(eq(activitySubmission.id, submissionId));
}

// A student's submitted versions of an activity, newest first. Drafts and withdrawn ones aren't
// work handed in.
export async function listSubmittedVersions(
  executor: Executor,
  activityId: string,
  studentUserId: string,
) {
  return executor
    .select({
      id: activitySubmission.id,
      version: activitySubmission.version,
      submittedAt: activitySubmission.submittedAt,
    })
    .from(activitySubmission)
    .where(
      and(
        eq(activitySubmission.classroomActivityId, activityId),
        eq(activitySubmission.studentUserId, studentUserId),
        eq(activitySubmission.status, "submitted"),
      ),
    )
    .orderBy(desc(activitySubmission.version));
}

// The observations a version includes, most recently observed first.
export async function listObservationsOfSubmission(executor: Executor, submissionId: string) {
  return executor
    .select(getTableColumns(growthObservation))
    .from(submissionObservation)
    .innerJoin(
      growthObservation,
      eq(growthObservation.id, submissionObservation.growthObservationId),
    )
    .where(eq(submissionObservation.activitySubmissionId, submissionId))
    .orderBy(desc(growthObservation.observedAt), desc(growthObservation.id));
}

// These observations, with the planting each is of and who recorded it, so the caller can check
// they may be included. Ones that don't exist are left out.
export async function findObservations(executor: Executor, observationIds: string[]) {
  if (observationIds.length === 0) return [];
  return executor
    .select({
      id: growthObservation.id,
      plantingId: growthObservation.plantingId,
      recordedByUserId: growthObservation.recordedByUserId,
    })
    .from(growthObservation)
    .where(inArray(growthObservation.id, observationIds));
}

// Swaps the observations a version includes for these.
export async function replaceObservations(
  executor: Executor,
  submissionId: string,
  observationIds: string[],
) {
  await executor
    .delete(submissionObservation)
    .where(eq(submissionObservation.activitySubmissionId, submissionId));
  if (observationIds.length === 0) return;
  await executor.insert(submissionObservation).values(
    observationIds.map((growthObservationId) => ({
      activitySubmissionId: submissionId,
      growthObservationId,
    })),
  );
}

// A version's evidence files, oldest first, with what is needed to link to each.
export async function listEvidenceOfSubmission(executor: Executor, submissionId: string) {
  return executor
    .select({
      storedFileId: submissionEvidence.storedFileId,
      evidenceKind: submissionEvidence.evidenceKind,
      caption: submissionEvidence.caption,
      createdAt: submissionEvidence.createdAt,
      mediaType: storedFile.mediaType,
      storageObjectKey: storedFile.storageObjectKey,
    })
    .from(submissionEvidence)
    .innerJoin(storedFile, eq(storedFile.id, submissionEvidence.storedFileId))
    .where(eq(submissionEvidence.activitySubmissionId, submissionId))
    .orderBy(asc(submissionEvidence.createdAt), asc(submissionEvidence.storedFileId));
}

export async function insertEvidence(
  executor: Executor,
  values: {
    activitySubmissionId: string;
    storedFileId: string;
    evidenceKind: "photo" | "document";
    caption: string | null;
  },
) {
  const [created] = await executor
    .insert(submissionEvidence)
    .values(values)
    .onConflictDoNothing()
    .returning();
  return created;
}

// Copies one version's observations and evidence onto another, for a student starting again from
// their last version.
export async function copyContents(executor: Executor, fromId: string, toId: string) {
  await executor.execute(sql`
    insert into ${submissionObservation} (activity_submission_id, growth_observation_id)
    select ${toId}, growth_observation_id from ${submissionObservation}
    where activity_submission_id = ${fromId}`);
  await executor.execute(sql`
    insert into ${submissionEvidence} (activity_submission_id, stored_file_id, evidence_kind, caption, created_at)
    select ${toId}, stored_file_id, evidence_kind, caption, created_at from ${submissionEvidence}
    where activity_submission_id = ${fromId}`);
}

export async function removeEvidence(executor: Executor, submissionId: string, fileId: string) {
  const removed = await executor
    .delete(submissionEvidence)
    .where(
      and(
        eq(submissionEvidence.activitySubmissionId, submissionId),
        eq(submissionEvidence.storedFileId, fileId),
      ),
    )
    .returning({ storedFileId: submissionEvidence.storedFileId });
  return removed.length > 0;
}

// Of these files, the ones no submission version has any more, with where each is stored.
export async function findUnusedEvidenceFiles(executor: Executor, fileIds: string[]) {
  if (fileIds.length === 0) return [];
  const used = await executor
    .select({ storedFileId: submissionEvidence.storedFileId })
    .from(submissionEvidence)
    .where(inArray(submissionEvidence.storedFileId, fileIds));
  const usedIds = new Set(used.map((row) => row.storedFileId));
  const unused = fileIds.filter((id) => !usedIds.has(id));
  if (unused.length === 0) return [];
  return executor
    .select({ id: storedFile.id, storageObjectKey: storedFile.storageObjectKey })
    .from(storedFile)
    .where(inArray(storedFile.id, unused));
}

// The ids of a version's evidence files.
export async function listEvidenceFileIds(executor: Executor, submissionId: string) {
  const rows = await executor
    .select({ storedFileId: submissionEvidence.storedFileId })
    .from(submissionEvidence)
    .where(eq(submissionEvidence.activitySubmissionId, submissionId));
  return rows.map((row) => row.storedFileId);
}

export async function countEvidence(executor: Executor, submissionId: string) {
  const [row] = await executor
    .select({ total: count() })
    .from(submissionEvidence)
    .where(eq(submissionEvidence.activitySubmissionId, submissionId));
  return row?.total ?? 0;
}

// Whether this file is already evidence on the version.
export async function hasEvidence(executor: Executor, submissionId: string, fileId: string) {
  const [row] = await executor
    .select({ storedFileId: submissionEvidence.storedFileId })
    .from(submissionEvidence)
    .where(
      and(
        eq(submissionEvidence.activitySubmissionId, submissionId),
        eq(submissionEvidence.storedFileId, fileId),
      ),
    );
  return Boolean(row);
}

// For each of these activities and students, the student's latest submitted version, keyed by
// activity then student. Drafts and withdrawn versions don't count. Used to work out who has
// submitted several activities at once.
export async function findLatestSubmissionsOfActivities(
  executor: Executor,
  activityIds: string[],
  studentUserIds: string[],
) {
  const byActivity = new Map<string, Map<string, { id: string; submittedAt: Date | null }>>(
    activityIds.map((id) => [id, new Map()]),
  );
  if (activityIds.length === 0 || studentUserIds.length === 0) return byActivity;
  const rows = await executor
    .selectDistinctOn([activitySubmission.classroomActivityId, activitySubmission.studentUserId], {
      id: activitySubmission.id,
      activityId: activitySubmission.classroomActivityId,
      studentUserId: activitySubmission.studentUserId,
      submittedAt: activitySubmission.submittedAt,
    })
    .from(activitySubmission)
    .where(
      and(
        inArray(activitySubmission.classroomActivityId, activityIds),
        eq(activitySubmission.status, "submitted"),
        inArray(activitySubmission.studentUserId, studentUserIds),
      ),
    )
    .orderBy(
      activitySubmission.classroomActivityId,
      activitySubmission.studentUserId,
      sql`${activitySubmission.version} desc`,
    );
  for (const row of rows) {
    byActivity.get(row.activityId)?.set(row.studentUserId, row);
  }
  return byActivity;
}

// For each of these activities, whether the student has a draft of it.
export async function findDraftActivityIds(
  executor: Executor,
  activityIds: string[],
  studentUserId: string,
) {
  if (activityIds.length === 0) return new Set<string>();
  const rows = await executor
    .select({ activityId: activitySubmission.classroomActivityId })
    .from(activitySubmission)
    .where(
      and(
        inArray(activitySubmission.classroomActivityId, activityIds),
        eq(activitySubmission.studentUserId, studentUserId),
        eq(activitySubmission.status, "draft"),
      ),
    );
  return new Set(rows.map((row) => row.activityId));
}

// The student's name, as their work is shown to educators.
export async function findStudentName(executor: Executor, userId: string) {
  const [found] = await executor
    .select({ userId: profile.id, firstName: profile.firstName, lastName: profile.lastName })
    .from(profile)
    .where(eq(profile.id, userId));
  return found;
}
