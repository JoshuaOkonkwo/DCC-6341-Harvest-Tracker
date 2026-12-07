import { randomUUID } from "node:crypto";
import { httpError } from "../lib/httpError.js";
import {
  PHOTO_BUCKET,
  createPhotoUploadUrl,
  createPhotoViewUrls,
  removePhotoFiles,
  submissionFolder,
} from "../lib/photoStorage.js";
import {
  requirementProgress,
  unmetMessage,
  type IncludedObservation,
} from "../lib/submissionRequirements.js";
import {
  copyContents,
  countEvidence,
  findLatestSubmissionsOfActivities,
  findNewestVersion,
  findObservations,
  findStudentName,
  findSubmission,
  findUnusedEvidenceFiles,
  hasEvidence,
  insertEvidence,
  insertSubmission,
  listEvidenceFileIds,
  listEvidenceOfSubmission,
  listObservationsOfSubmission,
  listSubmittedVersions,
  removeEvidence,
  removeSubmission,
  replaceObservations,
  updateSubmission,
  type Submission,
} from "../repositories/activitySubmissionRepository.js";
import {
  describeLinks,
  listRequirements,
  listStudentsOfClassroom,
  type Activity,
} from "../repositories/classroomActivityRepository.js";
import { listClassroomGardens } from "../repositories/classroomRepository.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import { listMeasurementsOf } from "../repositories/growthObservationRepository.js";
import { listPhotosOfObservations } from "../repositories/photoRepository.js";
import { findPlantingWithGarden } from "../repositories/plantingRepository.js";
import {
  findStoredFile,
  insertStoredFile,
  removeStoredFiles,
} from "../repositories/storedFileRepository.js";
import {
  managesActivities,
  participationStatusOf,
  requireActivity,
  type ClassroomContext,
} from "./classroomActivityService.js";
import { capabilitiesOnGarden, requireGardenCapability } from "./gardenAccess.js";
import { requireUploadedAsPromised, type PhotoMediaType } from "./photoService.js";

// Students' work on classroom activities: one version at a time, started as a draft, handed in,
// and possibly withdrawn or followed by a newer version. Educators and Managers of the class see
// the versions handed in. See docs/api.md, Activity submissions.

const SUBMISSION_NOT_FOUND = "Submission not found.";
const EVIDENCE_NOT_FOUND = "Evidence not found.";
const UPLOAD_NOT_FOUND = "Photo upload not found.";
const ONLY_STUDENTS = "Only this class's students can hand in work on its activities.";
const ONLY_THE_STUDENT = "Only the student whose work this is can change it.";
const CLOSED = "This activity is closed to new work.";
const NOT_A_DRAFT = "This version has been handed in. Start a new version to change it.";
const PLANTING_NOT_IN_ACTIVITY = "That planting isn't one this activity is about.";
const PLANTING_GONE =
  "The planting this work was about has been deleted. Choose another planting first.";

// The most evidence files one version can have, the same as an observation's photos.
export const MAX_EVIDENCE = 10;
const EVIDENCE_FULL = `This work already has ${MAX_EVIDENCE} photos attached, the most it can have. Remove one to add another.`;

const FILE_EXTENSIONS: Record<PhotoMediaType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
};

export type SubmissionAction =
  "edit" | "submit" | "discard" | "withdraw" | "reopen" | "start_new_version";

type Found = {
  submission: Submission;
  activity: Activity;
  context: ClassroomContext;
  isOwner: boolean;
};

// A version the caller may see: the student's own, at any status, and for the class's educators
// and Managers, a version that has been handed in. Anyone else, including someone who can't see
// the activity, is told it doesn't exist.
async function requireSubmission(
  tx: Executor,
  submissionId: string,
  userId: string,
  lock?: "update",
): Promise<Found> {
  const submission = await findSubmission(tx, submissionId, lock);
  if (!submission) throw httpError(404, SUBMISSION_NOT_FOUND);
  const { activity, context } = await requireActivity(
    tx,
    submission.classroomActivityId,
    userId,
  ).catch((error: { status?: number }) => {
    throw error.status === 404 ? httpError(404, SUBMISSION_NOT_FOUND) : error;
  });
  const isOwner = submission.studentUserId === userId;
  const isReviewer = managesActivities(context) && submission.status === "submitted";
  if (!isOwner && !isReviewer) throw httpError(404, SUBMISSION_NOT_FOUND);
  return { submission, activity, context, isOwner };
}

// The student's own draft, while the activity takes work. Others who can see it are refused.
async function requireOwnDraft(tx: Executor, submissionId: string, userId: string) {
  const found = await requireSubmission(tx, submissionId, userId, "update");
  if (!found.isOwner) throw httpError(403, ONLY_THE_STUDENT);
  if (found.submission.status !== "draft") throw httpError(409, NOT_A_DRAFT);
  if (found.activity.status !== "published") throw httpError(409, CLOSED);
  return found;
}

// A version can be about a planting the activity is about: the linked planting, a planting in the
// linked bed or garden, or, for an activity about nothing in particular, a planting in one of the
// class's gardens. The student must be able to see it. Anything else gets the same answer, so it
// reveals nothing about gardens the student can't see.
async function requirePlantingInActivity(
  tx: Executor,
  activity: Activity,
  userId: string,
  plantingId: string,
) {
  const found = await findPlantingWithGarden(tx, plantingId);
  if (!found) throw httpError(404, PLANTING_NOT_IN_ACTIVITY);
  let inScope: boolean;
  if (activity.plantingId) inScope = found.planting.id === activity.plantingId;
  else if (activity.gardenBedId) inScope = found.planting.gardenBedId === activity.gardenBedId;
  else if (activity.gardenId) inScope = found.gardenId === activity.gardenId;
  else {
    const classGardens = await listClassroomGardens(tx, activity.classroomId);
    inScope = classGardens.some((garden) => garden.id === found.gardenId);
  }
  if (!inScope) throw httpError(404, PLANTING_NOT_IN_ACTIVITY);
  await requireGardenCapability(tx, {
    gardenId: found.gardenId,
    userId,
    capability: "view",
    denied: PLANTING_NOT_IN_ACTIVITY,
    notFound: PLANTING_NOT_IN_ACTIVITY,
  });
}

// Only the student's own observations of the version's planting can be included, so the work
// handed in is theirs.
async function checkObservations(
  tx: Executor,
  plantingId: string | null,
  userId: string,
  observationIds: string[],
) {
  if (observationIds.length === 0) return;
  if (!plantingId) throw httpError(409, PLANTING_GONE);
  const found = new Map((await findObservations(tx, observationIds)).map((row) => [row.id, row]));
  observationIds.forEach((id, index) => {
    const observation = found.get(id);
    if (
      !observation ||
      observation.plantingId !== plantingId ||
      observation.recordedByUserId !== userId
    ) {
      throw httpError(
        400,
        `Invalid submission details: observationIds.${index}: Choose one of your own observations of this planting`,
      );
    }
  });
}

// What the student may do with a version. Only the newest version can be reopened as a draft or
// followed by a new one, and only while the activity takes work. A draft can be thrown away at any
// time.
function actionsFor(found: Found, newest: Submission | undefined): SubmissionAction[] {
  if (!found.isOwner) return [];
  const { submission, activity } = found;
  const open = activity.status === "published";
  const isNewest = newest?.id === submission.id;
  if (submission.status === "draft") return open ? ["edit", "submit", "discard"] : ["discard"];
  const actions: SubmissionAction[] = [];
  if (open && submission.status === "submitted") actions.push("withdraw");
  if (open && isNewest && submission.status === "withdrawn") actions.push("reopen");
  if (open && isNewest) actions.push("start_new_version");
  return actions;
}

// Everything about a version that is read from the database. View links are added afterwards, outside
// the transaction, since they come from Storage.
async function gather(tx: Executor, found: Found, userId: string) {
  const { submission, activity } = found;
  const [student, observationRows, evidenceRows, requirements, newest] = await Promise.all([
    findStudentName(tx, submission.studentUserId),
    listObservationsOfSubmission(tx, submission.id),
    listEvidenceOfSubmission(tx, submission.id),
    listRequirements(tx, [activity.id]),
    findNewestVersion(tx, activity.id, submission.studentUserId),
  ]);
  const observationIds = observationRows.map((row) => row.id);
  const [measurements, photoRows] = await Promise.all([
    listMeasurementsOf(tx, observationIds),
    listPhotosOfObservations(tx, observationIds),
  ]);

  let planting = null;
  if (submission.plantingId) {
    const links = await describeLinks(tx, [
      { gardenId: null, gardenBedId: null, plantingId: submission.plantingId },
    ]);
    const crop = links.plantings.get(submission.plantingId);
    if (crop) {
      const capabilities = await capabilitiesOnGarden(
        tx,
        {
          id: crop.gardenId,
          ownerUserId: crop.ownerUserId,
          organizationId: crop.organizationId,
          isPublic: crop.isPublic,
        },
        userId,
      );
      planting = {
        plantingId: crop.plantingId,
        cropName: crop.cropName,
        variety: crop.variety,
        gardenBedId: crop.gardenBedId,
        bedName: crop.bedName,
        gardenId: crop.gardenId,
        gardenName: crop.gardenName,
        canView: capabilities.includes("view"),
      };
    }
  }

  const included: IncludedObservation[] = observationRows.map((row) => ({
    measurements: measurements.get(row.id) ?? [],
    photoCount: photoRows.filter((photo) => photo.growthObservationId === row.id).length,
  }));
  const evidencePhotos = evidenceRows.filter((row) => row.evidenceKind === "photo").length;
  const rules = requirements.get(activity.id) ?? [];

  return {
    submission,
    activity,
    student,
    planting,
    observationRows,
    measurements,
    photoRows,
    evidenceRows,
    progress: requirementProgress(rules, included, evidencePhotos),
    actions: actionsFor(found, newest),
  };
}

type Gathered = Awaited<ReturnType<typeof gather>>;

// A version as the API returns it, with links to view its photos.
async function present(gathered: Gathered) {
  const { submission, activity, student, observationRows, measurements, photoRows, evidenceRows } =
    gathered;
  const urls = await createPhotoViewUrls([
    ...photoRows.map((row) => row.storageObjectKey),
    ...evidenceRows.map((row) => row.storageObjectKey),
  ]);
  return {
    id: submission.id,
    activityId: activity.id,
    classroomId: activity.classroomId,
    version: submission.version,
    status: submission.status,
    submittedAt: submission.submittedAt,
    late: submission.submittedAt ? submission.submittedAt > activity.dueAt : null,
    createdAt: submission.createdAt,
    updatedAt: submission.updatedAt,
    student: student ?? { userId: submission.studentUserId, firstName: "", lastName: "" },
    planting: gathered.planting,
    observations: observationRows.map((row) => ({
      id: row.id,
      plantingId: row.plantingId,
      observedAt: row.observedAt,
      notes: row.notes,
      recordedByUserId: row.recordedByUserId,
      measurements: measurements.get(row.id) ?? [],
      photos: photoRows
        .filter((photo) => photo.growthObservationId === row.id)
        .map((photo) => ({
          id: photo.id,
          caption: photo.caption,
          createdAt: photo.createdAt,
          mediaType: photo.mediaType,
          uploadedByUserId: photo.uploadedByUserId,
          url: urls.get(photo.storageObjectKey) ?? null,
        })),
    })),
    evidence: evidenceRows.map((row) => ({
      storedFileId: row.storedFileId,
      evidenceKind: row.evidenceKind,
      caption: row.caption,
      mediaType: row.mediaType,
      createdAt: row.createdAt,
      url: urls.get(row.storageObjectKey) ?? null,
    })),
    requirements: gathered.progress.map((item) => ({
      requirementId: item.id,
      requirementType: item.requirementType,
      metricName: item.metricName,
      expectedUnit: item.expectedUnit,
      minimumCount: item.minimumCount,
      count: item.count,
      met: item.met,
    })),
    actions: gathered.actions,
  };
}

export type SubmissionDetail = Awaited<ReturnType<typeof present>>;

// Reads a version again after a change, and presents it.
async function reread(tx: Executor, submissionId: string, userId: string) {
  return gather(tx, await requireSubmission(tx, submissionId, userId), userId);
}

// Deletes files no version has any more, from the database here and from Storage after the
// transaction. Returns where they were stored.
async function dropUnusedFiles(tx: Executor, fileIds: string[]) {
  const unused = await findUnusedEvidenceFiles(tx, fileIds);
  await removeStoredFiles(
    tx,
    unused.map((file) => file.id),
  );
  return unused.map((file) => file.storageObjectKey);
}

// A student starts a version of their work on an open activity, about one of its plantings. If
// they've handed in or withdrawn one before, the new version starts from it: its evidence, and its
// observations when the planting is the same. A student works on one draft at a time.
export async function startSubmission(
  userId: string,
  activityId: string,
  input: { plantingId: string },
) {
  const gathered = await inTransaction(async (tx) => {
    // Locking the activity keeps its requirements from changing while the version is started.
    const { activity, context } = await requireActivity(tx, activityId, userId, "update");
    if (context.role !== "student") throw httpError(403, ONLY_STUDENTS);
    if (activity.status !== "published") throw httpError(409, CLOSED);
    const newest = await findNewestVersion(tx, activityId, userId);
    if (newest?.status === "draft") {
      throw httpError(409, "You already have a draft of this activity. Carry on with that one.");
    }
    await requirePlantingInActivity(tx, activity, userId, input.plantingId);

    const created = await insertSubmission(tx, {
      classroomActivityId: activityId,
      studentUserId: userId,
      version: (newest?.version ?? 0) + 1,
      plantingId: input.plantingId,
    });
    if (newest) {
      await copyContents(tx, newest.id, created.id);
      if (newest.plantingId !== input.plantingId) await replaceObservations(tx, created.id, []);
    }
    return reread(tx, created.id, userId);
  });
  return present(gathered);
}

// The student's newest version of an activity, draft or not, and where they stand on it. Null
// before they've started.
export async function getMySubmission(userId: string, activityId: string) {
  const result = await inTransaction(async (tx) => {
    const { activity, context } = await requireActivity(tx, activityId, userId);
    if (context.role !== "student") throw httpError(403, ONLY_STUDENTS);
    const latest = await findLatestSubmissionsOfActivities(tx, [activityId], [userId]);
    const submittedAt = latest.get(activityId)?.get(userId)?.submittedAt;
    const status = participationStatusOf(submittedAt, activity.dueAt, Date.now());
    const newest = await findNewestVersion(tx, activityId, userId);
    return { status, gathered: newest ? await reread(tx, newest.id, userId) : null };
  });
  return {
    status: result.status,
    submission: result.gathered ? await present(result.gathered) : null,
  };
}

export async function getSubmission(userId: string, submissionId: string) {
  return present(await inTransaction((tx) => reread(tx, submissionId, userId)));
}

// Changes a draft's planting, or the observations it includes. Moving to another planting takes out
// the observations of the old one, unless new ones are sent with it.
export async function changeSubmission(
  userId: string,
  submissionId: string,
  input: { plantingId?: string; observationIds?: string[] },
) {
  const gathered = await inTransaction(async (tx) => {
    const { submission, activity } = await requireOwnDraft(tx, submissionId, userId);
    let plantingId = submission.plantingId;
    if (input.plantingId !== undefined && input.plantingId !== plantingId) {
      await requirePlantingInActivity(tx, activity, userId, input.plantingId);
      plantingId = input.plantingId;
      await updateSubmission(tx, submissionId, { plantingId });
      if (input.observationIds === undefined) await replaceObservations(tx, submissionId, []);
    }
    if (input.observationIds !== undefined) {
      await checkObservations(tx, plantingId, userId, input.observationIds);
      await replaceObservations(tx, submissionId, input.observationIds);
    }
    return reread(tx, submissionId, userId);
  });
  return present(gathered);
}

// Step 1 of attaching a photo to a draft: records the pending file and returns where to upload it.
export async function startEvidenceUpload(
  userId: string,
  submissionId: string,
  input: { filename: string; mediaType: PhotoMediaType; byteSize: number },
) {
  return inTransaction(async (tx) => {
    const { activity } = await requireOwnDraft(tx, submissionId, userId);
    if ((await countEvidence(tx, submissionId)) >= MAX_EVIDENCE)
      throw httpError(409, EVIDENCE_FULL);
    const objectKey = `${submissionFolder(activity.classroomId, submissionId)}${randomUUID()}.${FILE_EXTENSIONS[input.mediaType]}`;
    const file = await insertStoredFile(tx, {
      storageBucket: PHOTO_BUCKET,
      storageObjectKey: objectKey,
      originalFilename: input.filename,
      mediaType: input.mediaType,
      byteSize: input.byteSize,
      uploadedByUserId: userId,
    });
    return { storedFileId: file.id, uploadUrl: await createPhotoUploadUrl(objectKey) };
  });
}

// Step 3, after the file is uploaded: checks it's what was promised and attaches it. Only the
// student who started an upload can attach it, and only to the version it was started for.
export async function attachEvidence(
  userId: string,
  submissionId: string,
  input: { storedFileId: string; caption?: string },
) {
  const file = await inTransaction(async (tx) => {
    const { activity } = await requireOwnDraft(tx, submissionId, userId);
    const found = await findStoredFile(tx, input.storedFileId);
    if (
      !found ||
      found.uploadedByUserId !== userId ||
      !found.storageObjectKey.startsWith(submissionFolder(activity.classroomId, submissionId))
    ) {
      throw httpError(404, UPLOAD_NOT_FOUND);
    }
    if (await hasEvidence(tx, submissionId, found.id)) {
      throw httpError(409, "This photo has already been added.");
    }
    return found;
  });

  await requireUploadedAsPromised(file);

  const gathered = await inTransaction(async (tx) => {
    await requireOwnDraft(tx, submissionId, userId);
    if ((await countEvidence(tx, submissionId)) >= MAX_EVIDENCE)
      throw httpError(409, EVIDENCE_FULL);
    const attached = await insertEvidence(tx, {
      activitySubmissionId: submissionId,
      storedFileId: file.id,
      evidenceKind: "photo",
      caption: input.caption ?? null,
    });
    if (!attached) throw httpError(409, "This photo has already been added.");
    return reread(tx, submissionId, userId);
  });
  return present(gathered);
}

// Takes a photo off a draft. Its file is deleted once no version has it.
export async function detachEvidence(userId: string, submissionId: string, storedFileId: string) {
  const { gathered, removedKeys } = await inTransaction(async (tx) => {
    await requireOwnDraft(tx, submissionId, userId);
    if (!(await removeEvidence(tx, submissionId, storedFileId))) {
      throw httpError(404, EVIDENCE_NOT_FOUND);
    }
    const keys = await dropUnusedFiles(tx, [storedFileId]);
    return { gathered: await reread(tx, submissionId, userId), removedKeys: keys };
  });
  await removePhotoFiles(removedKeys);
  return present(gathered);
}

// Throws away a draft, at any time. Files only it had are deleted.
export async function discardSubmission(userId: string, submissionId: string) {
  const removedKeys = await inTransaction(async (tx) => {
    const { submission, isOwner } = await requireSubmission(tx, submissionId, userId, "update");
    if (!isOwner) throw httpError(403, ONLY_THE_STUDENT);
    if (submission.status !== "draft") {
      throw httpError(409, "Only a draft can be discarded. Withdraw work that's been handed in.");
    }
    const fileIds = await listEvidenceFileIds(tx, submissionId);
    await removeSubmission(tx, submissionId);
    return dropUnusedFiles(tx, fileIds);
  });
  await removePhotoFiles(removedKeys);
}

// Hands in a draft that meets every requirement. After the due date it counts as late; late work
// is accepted while the activity is open.
export async function submitSubmission(userId: string, submissionId: string) {
  const gathered = await inTransaction(async (tx) => {
    const { submission } = await requireOwnDraft(tx, submissionId, userId);
    if (!submission.plantingId) throw httpError(409, PLANTING_GONE);
    const before = await reread(tx, submissionId, userId);
    const unmet = unmetMessage(before.progress);
    if (unmet) throw httpError(400, unmet);
    await updateSubmission(tx, submissionId, { status: "submitted", submittedAt: new Date() });
    return reread(tx, submissionId, userId);
  });
  return present(gathered);
}

// Takes back work that was handed in, while the activity is open. The student then stands on
// their previous handed-in version, if any.
export async function withdrawSubmission(userId: string, submissionId: string) {
  const gathered = await inTransaction(async (tx) => {
    const { submission, activity, isOwner } = await requireSubmission(
      tx,
      submissionId,
      userId,
      "update",
    );
    if (!isOwner) throw httpError(403, ONLY_THE_STUDENT);
    if (submission.status !== "submitted") {
      throw httpError(409, "Only work that's been handed in can be withdrawn.");
    }
    if (activity.status !== "published") throw httpError(409, CLOSED);
    await updateSubmission(tx, submissionId, { status: "withdrawn" });
    return reread(tx, submissionId, userId);
  });
  return present(gathered);
}

// Turns the student's newest version back from withdrawn into a draft, with everything it held, so
// they can change it and hand it in again without starting a new version. It's no longer a
// handed-in version, so it leaves the educators' list of the student's versions until it's handed
// in again.
export async function reopenSubmission(userId: string, submissionId: string) {
  const gathered = await inTransaction(async (tx) => {
    const { submission, isOwner } = await requireSubmission(tx, submissionId, userId, "update");
    if (!isOwner) throw httpError(403, ONLY_THE_STUDENT);
    if (submission.status !== "withdrawn") {
      throw httpError(409, "Only withdrawn work can be turned back into a draft.");
    }
    // Locking the activity, as starting a version does, so a new version can't be started at the
    // same moment and leave the student with two drafts.
    const { activity } = await requireActivity(
      tx,
      submission.classroomActivityId,
      userId,
      "update",
    );
    if (activity.status !== "published") throw httpError(409, CLOSED);
    const newest = await findNewestVersion(tx, submission.classroomActivityId, userId);
    if (newest?.id !== submission.id) {
      throw httpError(409, "Only your newest version can be turned back into a draft.");
    }
    await updateSubmission(tx, submissionId, { status: "draft", submittedAt: null });
    return reread(tx, submissionId, userId);
  });
  return present(gathered);
}

// Every version a student of the class has handed in, newest first, for the class's educators and
// Managers. Only the class's current students can be asked about.
export async function listStudentSubmissions(
  userId: string,
  activityId: string,
  studentUserId: string,
) {
  return inTransaction(async (tx) => {
    const { activity, context } = await requireActivity(tx, activityId, userId);
    if (!managesActivities(context)) {
      throw httpError(403, "Only this class's educators and Managers can see students' work.");
    }
    const students = await listStudentsOfClassroom(tx, activity.classroomId);
    if (!students.some((student) => student.userId === studentUserId)) {
      throw httpError(404, "That student isn't in this class.");
    }
    const versions = await listSubmittedVersions(tx, activityId, studentUserId);
    return versions.map((version) => ({
      ...version,
      late: version.submittedAt ? version.submittedAt > activity.dueAt : null,
    }));
  });
}
