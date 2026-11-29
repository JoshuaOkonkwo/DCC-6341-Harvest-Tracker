import { db } from "../../../src/db/index.js";
import { activitySubmission } from "../../../src/db/schema/index.js";
import {
  addClassroomGardens,
  addClassroomMembers,
  createClassroom,
} from "../../../src/services/classroomService.js";
import { addBed, createPlanting } from "./beds.js";
import type { createFixtures } from "./fixtures.js";

type Fixtures = ReturnType<typeof createFixtures>;

// Planting dates are calendar days stored at noon UTC, as the app sends them.
const PLANTED_AT = "2026-03-15T12:00:00.000Z";

const DAY_MS = 24 * 60 * 60 * 1000;

// A due date this many days from now (negative for one that has passed), as the app sends it.
export function inDays(days: number) {
  return new Date(Date.now() + days * DAY_MS).toISOString();
}

// An educational school for activity tests:
// - the owner, a second Manager, a Contributor who teaches Biology, a Contributor who teaches
//   nothing, two Viewer students in Biology, a Viewer in no class, and someone outside the school
// - Biology uses the school garden, which has Bed A with a tomato planting
// - a second garden the class doesn't use, with its own bed and planting
// - Chemistry, a second class, with its own student
export async function createSchool(fixtures: Fixtures) {
  const owner = await fixtures.user("Maya", "Lopez");
  const { organization } = await fixtures.organizationWithManager(owner, {
    organizationType: "educational",
  });
  const member = async (first: string, last: string, roleName: string) => {
    const userId = await fixtures.user(first, last);
    const membership = await fixtures.member(organization.id, userId, roleName);
    return { userId, membershipId: membership.id };
  };
  const manager = await member("Mona", "Manager", "Manager");
  const teacher = await member("Tess", "Teacher", "Contributor");
  const otherTeacher = await member("Otto", "Other", "Contributor");
  const student = await member("Stu", "Adams", "Viewer");
  const secondStudent = await member("Sam", "Baker", "Viewer");
  const chemistryStudent = await member("Cara", "Chem", "Viewer");
  const bystander = await member("Bea", "Bystander", "Viewer");
  const outsider = await fixtures.user("Sue", "Stranger");

  const classGarden = await fixtures.organizationGarden(organization.id, owner);
  const bed = await addBed(owner, classGarden.id, { name: "Bed A" });
  const tomato = await createPlanting(owner, bed.id, {
    cropName: "Tomato",
    variety: "Roma",
    plantedAt: PLANTED_AT,
    initialQuantity: "6",
    initialQuantityUnit: "plants",
  });
  const otherGarden = await fixtures.organizationGarden(organization.id, owner);
  const otherBed = await addBed(owner, otherGarden.id, { name: "Bed Z" });
  const otherPlanting = await createPlanting(owner, otherBed.id, {
    cropName: "Kale",
    plantedAt: PLANTED_AT,
    initialQuantity: "4",
    initialQuantityUnit: "plants",
  });

  const biology = await createClassroom(owner, organization.id, { name: "Biology" });
  await addClassroomMembers(owner, biology.id, {
    role: "educator",
    organizationMembershipIds: [teacher.membershipId],
  });
  await addClassroomMembers(owner, biology.id, {
    role: "student",
    organizationMembershipIds: [student.membershipId, secondStudent.membershipId],
  });
  await addClassroomGardens(owner, biology.id, [classGarden.id]);

  const chemistry = await createClassroom(owner, organization.id, { name: "Chemistry" });
  await addClassroomMembers(owner, chemistry.id, {
    role: "student",
    organizationMembershipIds: [chemistryStudent.membershipId],
  });

  return {
    organization,
    owner,
    manager,
    teacher,
    otherTeacher,
    student,
    secondStudent,
    chemistryStudent,
    bystander,
    outsider,
    classGarden,
    bed,
    tomato,
    otherGarden,
    otherBed,
    otherPlanting,
    biology,
    chemistry,
  };
}

// Records a version of a student's work directly, standing in for submitting, which comes with
// student submissions (Feature 8 Story 5).
export async function recordSubmission(values: {
  activityId: string;
  studentUserId: string;
  version?: number;
  plantingId?: string;
  status?: "draft" | "submitted" | "withdrawn";
  submittedAt?: Date | null;
}) {
  const status = values.status ?? "submitted";
  const [created] = await db
    .insert(activitySubmission)
    .values({
      classroomActivityId: values.activityId,
      studentUserId: values.studentUserId,
      version: values.version ?? 1,
      plantingId: values.plantingId ?? null,
      status,
      submittedAt: values.submittedAt ?? (status === "draft" ? null : new Date()),
    })
    .returning();
  if (!created) throw new Error("Failed to record test submission");
  return created;
}
