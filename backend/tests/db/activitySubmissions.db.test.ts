import { eq, inArray, like, or } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { classroomActivity, gardenRoleOverride, storedFile } from "../../src/db/schema/index.js";
import { PHOTO_BUCKET, classroomFolder } from "../../src/lib/photoStorage.js";
import { supabaseAdmin } from "../../src/lib/supabase.js";
import { findBuiltInRole } from "../../src/repositories/resourceRoleRepository.js";
import {
  attachEvidence,
  changeSubmission,
  detachEvidence,
  discardSubmission,
  getMySubmission,
  getSubmission,
  listStudentSubmissions,
  reopenSubmission,
  startEvidenceUpload,
  startSubmission,
  submitSubmission,
  withdrawSubmission,
} from "../../src/services/activitySubmissionService.js";
import {
  changeActivity,
  createActivity,
  getActivityParticipation,
  listActivitiesOfClassroom,
} from "../../src/services/classroomActivityService.js";
import { deleteClassroom } from "../../src/services/classroomService.js";
import { createObservation } from "../../src/services/growthObservationService.js";
import { createPlanting } from "./support/beds.js";
import { errorMessage, errorStatus } from "./support/errors.js";
import { createFixtures } from "./support/fixtures.js";
import { createSchool, inDays } from "./support/school.js";

// Feature 8 Stories 5 and 6 (D6HT-96, D6HT-97, D6HT-98): students hand in work on a classroom
// activity, and the class's educators see who has and open what they handed in. See docs/api.md,
// Activity submissions.

const fixtures = createFixtures();
const classroomIds: string[] = [];

// Evidence files outlive the classes fixtures removes, and would stop their users being deleted.
afterEach(async () => {
  const ids = classroomIds.splice(0);
  if (ids.length > 0) {
    const files = await db
      .select()
      .from(storedFile)
      .where(or(...ids.map((id) => like(storedFile.storageObjectKey, `${classroomFolder(id)}%`))));
    if (files.length > 0) {
      await db.delete(storedFile).where(
        inArray(
          storedFile.id,
          files.map((file) => file.id),
        ),
      );
      await supabaseAdmin.storage
        .from(PHOTO_BUCKET)
        .remove(files.map((file) => file.storageObjectKey));
    }
  }
  await fixtures.cleanup();
});

const IMAGE = Buffer.from("not really an image, but Storage only checks the declared type");
const PNG = { filename: "worksheet.png", mediaType: "image/png" as const, byteSize: IMAGE.length };
const HOUR_MS = 60 * 60 * 1000;

type School = Awaited<ReturnType<typeof createSchool>>;

// The school's students are Viewers. Here everyone holding Viewer acts as a Contributor on the
// class's garden, so students can record their own observations there.
async function letStudentsRecord(school: School) {
  const viewer = await findBuiltInRole(db, "Viewer");
  const contributor = await findBuiltInRole(db, "Contributor");
  if (!viewer || !contributor) throw new Error("Built-in roles are missing");
  await db.insert(gardenRoleOverride).values({
    gardenId: school.classGarden.id,
    resourceRoleId: viewer.id,
    accessRoleId: contributor.id,
  });
}

async function school() {
  const created = await createSchool(fixtures);
  classroomIds.push(created.biology.id, created.chemistry.id);
  await letStudentsRecord(created);
  return created;
}

// Two height measurements in cm and a photo, about Bed A.
async function measureActivity(s: School) {
  return createActivity(s.teacher.userId, s.biology.id, {
    title: "Measure the tomatoes",
    instructions: "Measure the height of each plant from the soil.",
    dueAt: inDays(3),
    link: { kind: "bed", id: s.bed.id },
    requirements: [
      { requirementType: "measurement", metricName: "height", expectedUnit: "cm", minimumCount: 2 },
      { requirementType: "photo", minimumCount: 1 },
    ],
    status: "published",
  });
}

async function observe(userId: string, plantingId: string, heights: string[]) {
  return createObservation(userId, plantingId, {
    observedAt: new Date().toISOString(),
    notes: "Growing well",
    measurements: heights.map((value, i) => ({
      metricName: i === 0 ? "height" : `height ${i}`,
      value,
      unit: "cm",
    })),
    photos: [],
  });
}

async function sendFile(uploadUrl: string) {
  const res = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "image/png" },
    body: new Uint8Array(IMAGE),
  });
  if (!res.ok) throw new Error(`Upload failed: ${res.status} ${await res.text()}`);
}

async function addEvidence(userId: string, submissionId: string, caption?: string) {
  const { storedFileId, uploadUrl } = await startEvidenceUpload(userId, submissionId, PNG);
  await sendFile(uploadUrl);
  return {
    storedFileId,
    detail: await attachEvidence(userId, submissionId, { storedFileId, caption }),
  };
}

async function fileExists(objectKey: string) {
  const { data } = await supabaseAdmin.storage.from(PHOTO_BUCKET).exists(objectKey);
  return data;
}

async function objectKeyOf(storedFileId: string) {
  const [file] = await db.select().from(storedFile).where(eq(storedFile.id, storedFileId));
  return file?.storageObjectKey;
}

// A version that meets measureActivity's requirements, handed in.
async function handIn(s: School, activityId: string, userId = s.student.userId) {
  const draft = await startSubmission(userId, activityId, { plantingId: s.tomato.id });
  const first = await observe(userId, s.tomato.id, ["18"]);
  const second = await observe(userId, s.tomato.id, ["21"]);
  await changeSubmission(userId, draft.id, { observationIds: [first.id, second.id] });
  await addEvidence(userId, draft.id, "Worksheet");
  return submitSubmission(userId, draft.id);
}

describe("handing in work", () => {
  it("lets a student build a draft, refuses it until it meets the requirements, then hands it in", async () => {
    const s = await school();
    const activity = await measureActivity(s);

    const draft = await startSubmission(s.student.userId, activity.id, { plantingId: s.tomato.id });
    expect(draft).toMatchObject({
      version: 1,
      status: "draft",
      submittedAt: null,
      late: null,
      planting: { plantingId: s.tomato.id, bedName: "Bed A", canView: true },
      actions: ["edit", "submit", "discard"],
    });

    const first = await observe(s.student.userId, s.tomato.id, ["18"]);
    const withOne = await changeSubmission(s.student.userId, draft.id, {
      observationIds: [first.id],
    });
    expect(withOne.requirements).toEqual([
      expect.objectContaining({ requirementType: "measurement", count: 1, met: false }),
      expect.objectContaining({ requirementType: "photo", count: 0, met: false }),
    ]);
    expect(await errorMessage(submitSubmission(s.student.userId, draft.id))).toBe(
      "This work doesn't meet the activity's requirements yet. Still needed: 1 more height measurement in cm, 1 more photo.",
    );

    const second = await observe(s.student.userId, s.tomato.id, ["21"]);
    await changeSubmission(s.student.userId, draft.id, { observationIds: [first.id, second.id] });
    await addEvidence(s.student.userId, draft.id, "Worksheet");
    const submitted = await submitSubmission(s.student.userId, draft.id);

    expect(submitted).toMatchObject({
      status: "submitted",
      late: false,
      actions: ["withdraw", "start_new_version"],
    });
    expect(submitted.requirements.every((r) => r.met)).toBe(true);
    expect(submitted.submittedAt).not.toBeNull();
  });

  it("marks work as submitted for the educator, who can open it with its records and evidence", async () => {
    const s = await school();
    const activity = await measureActivity(s);
    const handedIn = await handIn(s, activity.id);

    const participation = await getActivityParticipation(s.teacher.userId, activity.id);
    expect(participation.students[0]).toMatchObject({
      userId: s.student.userId,
      status: "submitted",
      submissionId: handedIn.id,
    });

    const seen = await getSubmission(s.teacher.userId, handedIn.id);
    expect(seen.student).toEqual({
      userId: s.student.userId,
      firstName: "Stu",
      lastName: "Adams",
    });
    expect(seen.observations).toHaveLength(2);
    expect(seen.observations[0]?.measurements[0]).toMatchObject({
      metricName: "height",
      unit: "cm",
    });
    expect(seen.evidence).toEqual([
      expect.objectContaining({
        evidenceKind: "photo",
        caption: "Worksheet",
        url: expect.any(String),
      }),
    ]);
    expect(seen.actions).toEqual([]);
  });

  it("shows the educator the included records even when they can't open the garden", async () => {
    const s = await school();
    const activity = await measureActivity(s);
    const handedIn = await handIn(s, activity.id);
    await fixtures.hideGardenFromRole(s.classGarden.id, "Contributor");

    const seen = await getSubmission(s.teacher.userId, handedIn.id);

    expect(seen.planting).toMatchObject({ plantingId: s.tomato.id, canView: false });
    expect(seen.observations).toHaveLength(2);
  });

  it("counts work handed in after the due date as late", async () => {
    const s = await school();
    const activity = await measureActivity(s);
    await db
      .update(classroomActivity)
      .set({ dueAt: new Date(Date.now() - HOUR_MS) })
      .where(eq(classroomActivity.id, activity.id));

    const handedIn = await handIn(s, activity.id);

    expect(handedIn.late).toBe(true);
    const participation = await getActivityParticipation(s.teacher.userId, activity.id);
    expect(participation.counts).toMatchObject({ late: 1, missing: 1 });
  });
});

describe("who can hand in what", () => {
  it("only lets the class's students start work", async () => {
    const s = await school();
    const activity = await measureActivity(s);
    const start = (userId: string) =>
      startSubmission(userId, activity.id, { plantingId: s.tomato.id });

    expect(await errorStatus(start(s.teacher.userId))).toBe(403);
    expect(await errorStatus(start(s.owner))).toBe(403);
    expect(await errorStatus(start(s.chemistryStudent.userId))).toBe(404);
    expect(await errorStatus(start(s.bystander.userId))).toBe(404);
    expect(await errorStatus(start(s.outsider))).toBe(404);
  });

  it("only accepts a planting the activity is about", async () => {
    const s = await school();
    const activity = await measureActivity(s);

    const status = await errorStatus(
      startSubmission(s.student.userId, activity.id, { plantingId: s.otherPlanting.id }),
    );

    expect(status).toBe(404);
  });

  it("only includes the student's own observations of the version's planting", async () => {
    const s = await school();
    const activity = await measureActivity(s);
    const draft = await startSubmission(s.student.userId, activity.id, { plantingId: s.tomato.id });
    const classmates = await observe(s.secondStudent.userId, s.tomato.id, ["20"]);
    const pepper = await createPlanting(s.owner, s.bed.id, {
      cropName: "Pepper",
      plantedAt: "2026-03-15T12:00:00.000Z",
      initialQuantity: "2",
      initialQuantityUnit: "plants",
    });
    const otherPlanting = await observe(s.student.userId, pepper.id, ["9"]);

    for (const id of [classmates.id, otherPlanting.id]) {
      const result = changeSubmission(s.student.userId, draft.id, { observationIds: [id] });
      expect(await errorStatus(result)).toBe(400);
    }
  });

  it("takes out the old planting's observations when the planting changes", async () => {
    const s = await school();
    const activity = await measureActivity(s);
    const draft = await startSubmission(s.student.userId, activity.id, { plantingId: s.tomato.id });
    const tomatoObservation = await observe(s.student.userId, s.tomato.id, ["18"]);
    await changeSubmission(s.student.userId, draft.id, { observationIds: [tomatoObservation.id] });
    const pepper = await createPlanting(s.owner, s.bed.id, {
      cropName: "Pepper",
      plantedAt: "2026-03-15T12:00:00.000Z",
      initialQuantity: "2",
      initialQuantityUnit: "plants",
    });

    const moved = await changeSubmission(s.student.userId, draft.id, { plantingId: pepper.id });

    expect(moved.planting?.plantingId).toBe(pepper.id);
    expect(moved.observations).toEqual([]);
  });

  it("keeps drafts private to the student, and other students out of handed-in work", async () => {
    const s = await school();
    const activity = await measureActivity(s);
    const draft = await startSubmission(s.student.userId, activity.id, { plantingId: s.tomato.id });

    expect(await errorStatus(getSubmission(s.teacher.userId, draft.id))).toBe(404);
    expect(await errorStatus(getSubmission(s.secondStudent.userId, draft.id))).toBe(404);
    expect(
      await errorStatus(changeSubmission(s.teacher.userId, draft.id, { observationIds: [] })),
    ).toBe(404);

    const handedIn = await handIn(s, activity.id, s.secondStudent.userId);
    expect(await errorStatus(getSubmission(s.student.userId, handedIn.id))).toBe(404);
    expect(await errorStatus(getSubmission(s.otherTeacher.userId, handedIn.id))).toBe(404);
    expect(await errorStatus(getSubmission(s.chemistryStudent.userId, handedIn.id))).toBe(404);
  });

  it("allows one draft at a time", async () => {
    const s = await school();
    const activity = await measureActivity(s);
    await startSubmission(s.student.userId, activity.id, { plantingId: s.tomato.id });

    const again = startSubmission(s.student.userId, activity.id, { plantingId: s.tomato.id });

    expect(await errorStatus(again)).toBe(409);
  });

  it("takes no new work once the activity is closed, but a draft can still be thrown away", async () => {
    const s = await school();
    const activity = await measureActivity(s);
    const draft = await startSubmission(s.student.userId, activity.id, { plantingId: s.tomato.id });
    await changeActivity(s.teacher.userId, activity.id, { status: "closed" });

    expect(await errorMessage(submitSubmission(s.student.userId, draft.id))).toBe(
      "This activity is closed to new work.",
    );
    expect(await errorStatus(startEvidenceUpload(s.student.userId, draft.id, PNG))).toBe(409);
    await discardSubmission(s.student.userId, draft.id);
    expect(await errorStatus(getSubmission(s.student.userId, draft.id))).toBe(404);
  });

  it("fixes the activity's requirements once a student has started", async () => {
    const s = await school();
    const activity = await measureActivity(s);
    await startSubmission(s.student.userId, activity.id, { plantingId: s.tomato.id });

    const change = changeActivity(s.teacher.userId, activity.id, {
      requirements: [{ requirementType: "photo", minimumCount: 1 }],
    });

    expect(await errorStatus(change)).toBe(409);
  });
});

describe("versions", () => {
  it("starts a new version from the last one, and the educator sees the newest", async () => {
    const s = await school();
    const activity = await measureActivity(s);
    const first = await handIn(s, activity.id);

    const second = await startSubmission(s.student.userId, activity.id, {
      plantingId: s.tomato.id,
    });
    expect(second).toMatchObject({ version: 2, status: "draft" });
    expect(second.observations).toHaveLength(2);
    expect(second.evidence).toHaveLength(1);
    const submitted = await submitSubmission(s.student.userId, second.id);

    const participation = await getActivityParticipation(s.teacher.userId, activity.id);
    expect(participation.students[0]).toMatchObject({ submissionId: submitted.id, version: 2 });
    const versions = await listStudentSubmissions(s.teacher.userId, activity.id, s.student.userId);
    expect(versions.map((v) => v.id)).toEqual([submitted.id, first.id]);
  });

  it("falls back to the previous version when the newest is withdrawn", async () => {
    const s = await school();
    const activity = await measureActivity(s);
    const first = await handIn(s, activity.id);
    const second = await startSubmission(s.student.userId, activity.id, {
      plantingId: s.tomato.id,
    });
    await submitSubmission(s.student.userId, second.id);

    const withdrawn = await withdrawSubmission(s.student.userId, second.id);

    expect(withdrawn.status).toBe("withdrawn");
    const participation = await getActivityParticipation(s.teacher.userId, activity.id);
    expect(participation.students[0]).toMatchObject({ submissionId: first.id, version: 1 });
    expect(await errorStatus(getSubmission(s.teacher.userId, second.id))).toBe(404);
  });

  it("turns the newest withdrawn version back into a draft, to hand in again", async () => {
    const s = await school();
    const activity = await measureActivity(s);
    const first = await handIn(s, activity.id);
    const withdrawn = await withdrawSubmission(s.student.userId, first.id);
    expect(withdrawn.actions).toEqual(["reopen", "start_new_version"]);

    const reopened = await reopenSubmission(s.student.userId, first.id);

    expect(reopened).toMatchObject({
      id: first.id,
      version: 1,
      status: "draft",
      submittedAt: null,
      late: null,
      actions: ["edit", "submit", "discard"],
    });
    expect(reopened.observations).toHaveLength(2);
    expect(reopened.evidence).toHaveLength(1);
    // A draft again, so the educator no longer sees it.
    expect(await errorStatus(getSubmission(s.teacher.userId, first.id))).toBe(404);
    expect(await listStudentSubmissions(s.teacher.userId, activity.id, s.student.userId)).toEqual(
      [],
    );
    const pending = await getActivityParticipation(s.teacher.userId, activity.id);
    expect(pending.students[0]).toMatchObject({ status: "pending", submissionId: null });

    const again = await submitSubmission(s.student.userId, first.id);
    expect(again).toMatchObject({ id: first.id, version: 1, status: "submitted" });
    const participation = await getActivityParticipation(s.teacher.userId, activity.id);
    expect(participation.students[0]).toMatchObject({ submissionId: first.id, version: 1 });
  });

  it("only turns the student's own newest withdrawn version into a draft, while the activity is open", async () => {
    const s = await school();
    const activity = await measureActivity(s);
    const first = await handIn(s, activity.id);
    const second = await startSubmission(s.student.userId, activity.id, {
      plantingId: s.tomato.id,
    });
    await submitSubmission(s.student.userId, second.id);

    // Handed in, not withdrawn.
    expect(await errorStatus(reopenSubmission(s.student.userId, second.id))).toBe(409);
    // The educator can see it, but it isn't theirs.
    expect(await errorStatus(reopenSubmission(s.teacher.userId, second.id))).toBe(403);
    // An older version, behind the newest.
    await withdrawSubmission(s.student.userId, first.id);
    expect(await errorMessage(reopenSubmission(s.student.userId, first.id))).toBe(
      "Only your newest version can be turned back into a draft.",
    );

    await withdrawSubmission(s.student.userId, second.id);
    await changeActivity(s.teacher.userId, activity.id, { status: "closed" });
    expect(await errorStatus(reopenSubmission(s.student.userId, second.id))).toBe(409);
  });

  it("keeps a shared evidence file until no version has it", async () => {
    const s = await school();
    const activity = await measureActivity(s);
    const first = await handIn(s, activity.id);
    const [evidence] = first.evidence;
    if (!evidence) throw new Error("Evidence is missing");
    const key = await objectKeyOf(evidence.storedFileId);
    const second = await startSubmission(s.student.userId, activity.id, {
      plantingId: s.tomato.id,
    });

    await detachEvidence(s.student.userId, second.id, evidence.storedFileId);

    expect(key && (await fileExists(key))).toBe(true);
    expect((await getSubmission(s.student.userId, first.id)).evidence).toHaveLength(1);
  });

  it("deletes a draft's own evidence files when it is thrown away", async () => {
    const s = await school();
    const activity = await measureActivity(s);
    const draft = await startSubmission(s.student.userId, activity.id, { plantingId: s.tomato.id });
    const { storedFileId } = await addEvidence(s.student.userId, draft.id);
    const key = await objectKeyOf(storedFileId);

    await discardSubmission(s.student.userId, draft.id);

    expect(await objectKeyOf(storedFileId)).toBeUndefined();
    expect(key && (await fileExists(key))).toBe(false);
  });
});

describe("progress", () => {
  it("tells the student where they stand on their newest version", async () => {
    const s = await school();
    const activity = await measureActivity(s);

    expect(await getMySubmission(s.student.userId, activity.id)).toEqual({
      status: "pending",
      submission: null,
    });
    await handIn(s, activity.id);
    const mine = await getMySubmission(s.student.userId, activity.id);
    expect(mine.status).toBe("submitted");
    expect(mine.submission?.version).toBe(1);
    expect(await errorStatus(getMySubmission(s.teacher.userId, activity.id))).toBe(403);
  });

  it("lists activities with counts for educators and each student's own status", async () => {
    const s = await school();
    const activity = await measureActivity(s);
    await handIn(s, activity.id);
    await startSubmission(s.secondStudent.userId, activity.id, { plantingId: s.tomato.id });
    const page = { when: "upcoming" as const, limit: 20 };

    const forTeacher = await listActivitiesOfClassroom(s.teacher.userId, s.biology.id, page);
    const forStudent = await listActivitiesOfClassroom(s.secondStudent.userId, s.biology.id, page);

    expect(forTeacher.items[0]).toMatchObject({
      participation: { students: 2, submitted: 1, pending: 1, late: 0, missing: 0 },
    });
    expect(forStudent.items[0]).toMatchObject({ myStatus: "pending", hasDraft: true });
    expect(forStudent.items[0]).not.toHaveProperty("participation");
  });

  it("only shows a student's versions to the class's educators, for its current students", async () => {
    const s = await school();
    const activity = await measureActivity(s);

    expect(
      await errorStatus(listStudentSubmissions(s.student.userId, activity.id, s.student.userId)),
    ).toBe(403);
    expect(
      await errorStatus(
        listStudentSubmissions(s.teacher.userId, activity.id, s.chemistryStudent.userId),
      ),
    ).toBe(404);
  });
});

it("deletes students' evidence files with the class", async () => {
  const s = await school();
  const activity = await measureActivity(s);
  const handedIn = await handIn(s, activity.id);
  const [evidence] = handedIn.evidence;
  if (!evidence) throw new Error("Evidence is missing");
  const key = await objectKeyOf(evidence.storedFileId);

  await deleteClassroom(s.owner, s.biology.id);

  expect(await objectKeyOf(evidence.storedFileId)).toBeUndefined();
  expect(key && (await fileExists(key))).toBe(false);
});
