import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { activitySubmission, classroomActivity } from "../../src/db/schema/index.js";
import { listClassroomMembers } from "../../src/repositories/classroomRepository.js";
import {
  changeActivity,
  createActivity,
  getActivityParticipation,
} from "../../src/services/classroomActivityService.js";
import { addClassroomMembers, removeClassroomMember } from "../../src/services/classroomService.js";
import { removeMember } from "../../src/services/organizationMemberService.js";
import { errorMessage, errorStatus } from "./support/errors.js";
import { createFixtures } from "./support/fixtures.js";
import { createSchool, inDays, recordSubmission } from "./support/school.js";

// D6HT-99: who has submitted a classroom activity, worked out from the class's current students,
// the activity's due date, and each student's latest submitted version (docs/api.md, Classroom
// activities). Submitting itself comes with Feature 8 Story 5, so these tests record versions
// directly.

const fixtures = createFixtures();
afterEach(() => fixtures.cleanup());

const HOUR_MS = 60 * 60 * 1000;

async function publishedActivity(
  school: Awaited<ReturnType<typeof createSchool>>,
  classroomId = school.biology.id,
) {
  return createActivity(school.owner, classroomId, {
    title: "Measure the tomatoes",
    instructions: "Measure the height of each plant.",
    dueAt: inDays(3),
    requirements: [{ requirementType: "measurement", metricName: "height", minimumCount: 1 }],
    status: "published",
  });
}

// Moves the due date, as if time had passed. The API never sets one in the past itself.
async function setDueAt(activityId: string, dueAt: Date) {
  await db.update(classroomActivity).set({ dueAt }).where(eq(classroomActivity.id, activityId));
}

function statusesOf(participation: Awaited<ReturnType<typeof getActivityParticipation>>) {
  return Object.fromEntries(participation.students.map((s) => [s.firstName, s.status]));
}

describe("getActivityParticipation", () => {
  it("shows every student as pending before the due date, by name", async () => {
    const school = await createSchool(fixtures);
    const activity = await publishedActivity(school);

    const participation = await getActivityParticipation(school.teacher.userId, activity.id);

    expect(participation.counts).toEqual({
      students: 2,
      submitted: 0,
      late: 0,
      missing: 0,
      pending: 2,
    });
    expect(participation.students).toEqual([
      expect.objectContaining({
        userId: school.student.userId,
        firstName: "Stu",
        lastName: "Adams",
        status: "pending",
        submissionId: null,
        version: null,
        submittedAt: null,
      }),
      expect.objectContaining({ userId: school.secondStudent.userId, status: "pending" }),
    ]);
  });

  it("marks work on time as submitted, after the due date as late, and none as missing", async () => {
    const school = await createSchool(fixtures);
    const activity = await publishedActivity(school);
    const dueAt = new Date(Date.now() - HOUR_MS);
    await setDueAt(activity.id, dueAt);
    await recordSubmission({
      activityId: activity.id,
      studentUserId: school.student.userId,
      submittedAt: new Date(dueAt.getTime() - HOUR_MS),
    });

    const participation = await getActivityParticipation(school.teacher.userId, activity.id);

    expect(statusesOf(participation)).toEqual({ Stu: "submitted", Sam: "missing" });
    expect(participation.counts).toMatchObject({ submitted: 1, missing: 1, late: 0, pending: 0 });

    await recordSubmission({
      activityId: activity.id,
      studentUserId: school.secondStudent.userId,
      submittedAt: new Date(),
    });
    const later = await getActivityParticipation(school.teacher.userId, activity.id);

    expect(statusesOf(later)).toEqual({ Stu: "submitted", Sam: "late" });
    expect(later.counts).toEqual({ students: 2, submitted: 1, late: 1, missing: 0, pending: 0 });
  });

  it("counts work submitted exactly at the due date as on time", async () => {
    const school = await createSchool(fixtures);
    const activity = await publishedActivity(school);
    const dueAt = new Date(Date.now() - HOUR_MS);
    await setDueAt(activity.id, dueAt);
    await recordSubmission({
      activityId: activity.id,
      studentUserId: school.student.userId,
      submittedAt: dueAt,
    });

    const participation = await getActivityParticipation(school.teacher.userId, activity.id);

    expect(statusesOf(participation).Stu).toBe("submitted");
  });

  it("updates when a submission is added or changed, going by the latest submitted version", async () => {
    const school = await createSchool(fixtures);
    const activity = await publishedActivity(school);
    const dueAt = new Date(Date.now() - HOUR_MS);
    await setDueAt(activity.id, dueAt);
    const stu = school.student.userId;
    const status = async () =>
      statusesOf(await getActivityParticipation(school.teacher.userId, activity.id)).Stu;

    // A draft that hasn't been submitted doesn't count.
    const first = await recordSubmission({
      activityId: activity.id,
      studentUserId: stu,
      status: "draft",
    });
    expect(await status()).toBe("missing");

    // Submitting it, before the due date.
    await db
      .update(activitySubmission)
      .set({ status: "submitted", submittedAt: new Date(dueAt.getTime() - HOUR_MS) })
      .where(eq(activitySubmission.id, first.id));
    expect(await status()).toBe("submitted");

    // A second version after the due date makes the latest work late.
    const second = await recordSubmission({
      activityId: activity.id,
      studentUserId: stu,
      version: 2,
    });
    const participation = await getActivityParticipation(school.teacher.userId, activity.id);
    expect(participation.students[0]).toMatchObject({
      status: "late",
      version: 2,
      submissionId: second.id,
    });

    // Withdrawing it goes back to the version before.
    await db
      .update(activitySubmission)
      .set({ status: "withdrawn" })
      .where(eq(activitySubmission.id, second.id));
    expect(await status()).toBe("submitted");

    // A third version still in draft doesn't replace the submitted one.
    await recordSubmission({
      activityId: activity.id,
      studentUserId: stu,
      version: 3,
      status: "draft",
    });
    expect(await status()).toBe("submitted");
  });

  it("only counts the class's current students, never another class's work", async () => {
    const school = await createSchool(fixtures);
    const biologyWork = await publishedActivity(school);
    const chemistryWork = await publishedActivity(school, school.chemistry.id);
    // The Chemistry student has work on Chemistry's activity, and a stray row on Biology's.
    await recordSubmission({
      activityId: chemistryWork.id,
      studentUserId: school.chemistryStudent.userId,
    });
    await recordSubmission({
      activityId: biologyWork.id,
      studentUserId: school.chemistryStudent.userId,
    });
    await recordSubmission({ activityId: chemistryWork.id, studentUserId: school.student.userId });

    const biology = await getActivityParticipation(school.teacher.userId, biologyWork.id);
    const chemistry = await getActivityParticipation(school.owner, chemistryWork.id);

    expect(biology.students.map((s) => s.firstName)).toEqual(["Stu", "Sam"]);
    expect(biology.counts).toMatchObject({ students: 2, submitted: 0, pending: 2 });
    expect(chemistry.students.map((s) => s.firstName)).toEqual(["Cara"]);
    expect(chemistry.counts).toMatchObject({ students: 1, submitted: 1 });
  });

  it("drops students who leave the class or the organization, and adds ones who join", async () => {
    const school = await createSchool(fixtures);
    const activity = await publishedActivity(school);
    await recordSubmission({ activityId: activity.id, studentUserId: school.student.userId });
    await recordSubmission({ activityId: activity.id, studentUserId: school.secondStudent.userId });

    const students = await listClassroomMembers(db, {
      classroomId: school.biology.id,
      role: "student",
      limit: 10,
    });
    const stu = students.items.find((s) => s.userId === school.student.userId);
    if (!stu) throw new Error("Student is missing");
    await removeClassroomMember(school.teacher.userId, stu.id);
    await removeMember(school.owner, school.secondStudent.membershipId);
    await addClassroomMembers(school.teacher.userId, school.biology.id, {
      role: "student",
      organizationMembershipIds: [school.bystander.membershipId],
    });

    const participation = await getActivityParticipation(school.teacher.userId, activity.id);

    expect(participation.students.map((s) => [s.firstName, s.status])).toEqual([
      ["Bea", "pending"],
    ]);
    expect(participation.counts).toEqual({
      students: 1,
      submitted: 0,
      late: 0,
      missing: 0,
      pending: 1,
    });
  });

  it("stays available once the activity is closed or archived", async () => {
    const school = await createSchool(fixtures);
    const activity = await publishedActivity(school);
    await recordSubmission({ activityId: activity.id, studentUserId: school.student.userId });

    await changeActivity(school.teacher.userId, activity.id, { status: "closed" });
    const closed = await getActivityParticipation(school.teacher.userId, activity.id);
    await changeActivity(school.teacher.userId, activity.id, { status: "archived" });
    const archived = await getActivityParticipation(school.manager.userId, activity.id);

    expect(closed.counts.submitted).toBe(1);
    expect(archived.counts.submitted).toBe(1);
  });

  it("has nothing to show for a draft", async () => {
    const school = await createSchool(fixtures);
    const activity = await createActivity(school.teacher.userId, school.biology.id, {
      title: "Draft",
      instructions: "Not ready",
      dueAt: inDays(3),
      requirements: [],
    });

    const attempt = getActivityParticipation(school.teacher.userId, activity.id);

    expect(await errorMessage(attempt)).toBe("Publish the activity to follow who has submitted.");
  });

  it("is only for the class's educators and Managers", async () => {
    const school = await createSchool(fixtures);
    const activity = await publishedActivity(school);
    const attempt = (userId: string) => errorStatus(getActivityParticipation(userId, activity.id));

    expect([
      await attempt(school.teacher.userId),
      await attempt(school.manager.userId),
      await attempt(school.owner),
      await attempt(school.student.userId),
      await attempt(school.secondStudent.userId),
      await attempt(school.otherTeacher.userId),
      await attempt(school.chemistryStudent.userId),
      await attempt(school.bystander.userId),
      await attempt(school.outsider),
    ]).toEqual([undefined, undefined, undefined, 403, 403, 403, 404, 404, 404]);
    expect(await errorMessage(getActivityParticipation(school.student.userId, activity.id))).toBe(
      "Only this class's educators and Managers can see who has submitted.",
    );
  });

  it("is hidden from a Chemistry educator looking at Biology", async () => {
    const school = await createSchool(fixtures);
    const activity = await publishedActivity(school);
    await addClassroomMembers(school.owner, school.chemistry.id, {
      role: "educator",
      organizationMembershipIds: [school.otherTeacher.membershipId],
    });

    const attempt = getActivityParticipation(school.otherTeacher.userId, activity.id);

    expect(await errorStatus(attempt)).toBe(403);
  });
});
