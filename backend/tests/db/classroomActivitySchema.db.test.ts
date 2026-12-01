import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import {
  activityRequirement,
  activitySubmission,
  classroom,
  classroomActivity,
  garden,
  gardenBed,
  planting,
} from "../../src/db/schema/index.js";
import { createFixtures } from "./support/fixtures.js";
import { createSchool, inDays, recordSubmission } from "./support/school.js";

// D6HT-92: what the database itself guarantees about activities, their requirements, and
// submissions, whatever the API does (docs/data-model.md, Classroom Activity).

const fixtures = createFixtures();
afterEach(() => fixtures.cleanup());

// Drizzle wraps driver errors, so the Postgres error code is on the cause.
async function pgErrorCode(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return (error as { cause?: { code?: string } }).cause?.code;
  }
  return undefined;
}

const CHECK_VIOLATION = "23514";
const UNIQUE_VIOLATION = "23505";

async function setup() {
  const school = await createSchool(fixtures);
  const insert = (values: Partial<typeof classroomActivity.$inferInsert> = {}) =>
    db
      .insert(classroomActivity)
      .values({
        classroomId: school.biology.id,
        title: "Measure",
        instructions: "Measure the plants.",
        dueAt: new Date(inDays(3)),
        createdByUserId: school.owner,
        ...values,
      })
      .returning();
  return { school, insert };
}

async function activityIn(insert: Awaited<ReturnType<typeof setup>>["insert"]) {
  const [created] = await insert();
  if (!created) throw new Error("Failed to create test activity");
  return created;
}

describe("classroom_activity", () => {
  it("starts as a draft with no publish date", async () => {
    const { insert } = await setup();

    const [created] = await insert();

    expect(created).toMatchObject({ status: "draft", publishedAt: null, gardenId: null });
  });

  it("links at most one of a garden, a bed, and a planting", async () => {
    const { school, insert } = await setup();

    const code = await pgErrorCode(
      insert({ gardenBedId: school.bed.id, plantingId: school.tomato.id }),
    );

    expect(code).toBe(CHECK_VIOLATION);
  });

  it("has a publish date exactly when it isn't a draft", async () => {
    const { insert } = await setup();

    expect(await pgErrorCode(insert({ status: "published" }))).toBe(CHECK_VIOLATION);
    expect(await pgErrorCode(insert({ publishedAt: new Date() }))).toBe(CHECK_VIOLATION);
    expect(await pgErrorCode(insert({ status: "closed", publishedAt: new Date() }))).toBe(
      undefined,
    );
  });

  it("needs a title and instructions that aren't blank", async () => {
    const { insert } = await setup();

    expect(await pgErrorCode(insert({ title: "  " }))).toBe(CHECK_VIOLATION);
    expect(await pgErrorCode(insert({ instructions: "" }))).toBe(CHECK_VIOLATION);
  });

  it("keeps the activity and drops the link when its planting, bed, or garden is deleted", async () => {
    const { school, insert } = await setup();
    const [onPlanting] = await insert({ plantingId: school.tomato.id });
    const [onBed] = await insert({ gardenBedId: school.bed.id });
    const [onGarden] = await insert({ gardenId: school.classGarden.id });

    await db.delete(planting).where(eq(planting.id, school.tomato.id));
    await db.delete(gardenBed).where(eq(gardenBed.id, school.bed.id));
    await db.delete(garden).where(eq(garden.id, school.classGarden.id));

    const rows = await db
      .select()
      .from(classroomActivity)
      .where(eq(classroomActivity.classroomId, school.biology.id));
    expect(rows.map((row) => row.id).sort()).toEqual(
      [onPlanting?.id, onBed?.id, onGarden?.id].sort(),
    );
    for (const row of rows) {
      expect([row.gardenId, row.gardenBedId, row.plantingId]).toEqual([null, null, null]);
    }
  });

  it("goes with its class, along with its requirements and submissions", async () => {
    const { school, insert } = await setup();
    const activity = await activityIn(insert);
    await db.insert(activityRequirement).values({
      classroomActivityId: activity.id,
      requirementType: "observation",
      position: 0,
    });
    await recordSubmission({ activityId: activity.id, studentUserId: school.student.userId });

    await db.delete(classroom).where(eq(classroom.id, school.biology.id));

    expect(
      await db.select().from(classroomActivity).where(eq(classroomActivity.id, activity.id)),
    ).toEqual([]);
    expect(
      await db
        .select()
        .from(activityRequirement)
        .where(eq(activityRequirement.classroomActivityId, activity.id)),
    ).toEqual([]);
    expect(
      await db
        .select()
        .from(activitySubmission)
        .where(eq(activitySubmission.classroomActivityId, activity.id)),
    ).toEqual([]);
  });
});

describe("activity_requirement", () => {
  async function requirementSetup() {
    const { school, insert } = await setup();
    const activity = await activityIn(insert);
    const add = (values: Partial<typeof activityRequirement.$inferInsert>) =>
      db.insert(activityRequirement).values({
        classroomActivityId: activity.id,
        requirementType: "observation",
        position: 0,
        ...values,
      });
    return { school, activity, add };
  }

  it("needs a metric exactly for a measurement, and a unit only on one", async () => {
    const { add } = await requirementSetup();

    expect(await pgErrorCode(add({ requirementType: "measurement" }))).toBe(CHECK_VIOLATION);
    expect(await pgErrorCode(add({ metricName: "height" }))).toBe(CHECK_VIOLATION);
    expect(await pgErrorCode(add({ requirementType: "photo", expectedUnit: "cm" }))).toBe(
      CHECK_VIOLATION,
    );
    expect(
      await pgErrorCode(add({ requirementType: "measurement", metricName: " ", position: 1 })),
    ).toBe(CHECK_VIOLATION);
    expect(
      await pgErrorCode(
        add({ requirementType: "measurement", metricName: "height", expectedUnit: "cm" }),
      ),
    ).toBe(undefined);
  });

  it("needs a minimum of at least 1, defaulting to 1", async () => {
    const { activity, add } = await requirementSetup();

    expect(await pgErrorCode(add({ minimumCount: 0 }))).toBe(CHECK_VIOLATION);
    await add({});
    const [stored] = await db
      .select()
      .from(activityRequirement)
      .where(eq(activityRequirement.classroomActivityId, activity.id));
    expect(stored?.minimumCount).toBe(1);
  });

  it("keeps each position once per activity", async () => {
    const { add } = await requirementSetup();
    await add({});

    expect(await pgErrorCode(add({ requirementType: "photo" }))).toBe(UNIQUE_VIOLATION);
  });
});

describe("activity_submission", () => {
  it("keeps each version once per student and activity", async () => {
    const { school, insert } = await setup();
    const activity = await activityIn(insert);
    await recordSubmission({ activityId: activity.id, studentUserId: school.student.userId });

    const again = recordSubmission({
      activityId: activity.id,
      studentUserId: school.student.userId,
    });
    const otherStudent = recordSubmission({
      activityId: activity.id,
      studentUserId: school.secondStudent.userId,
    });

    expect(await pgErrorCode(again)).toBe(UNIQUE_VIOLATION);
    expect(await pgErrorCode(otherStudent)).toBe(undefined);
  });

  it("counts versions from 1, and needs a submission time once submitted", async () => {
    const { school, insert } = await setup();
    const activity = await activityIn(insert);
    const base = { classroomActivityId: activity.id, studentUserId: school.student.userId };

    expect(await pgErrorCode(db.insert(activitySubmission).values({ ...base, version: 0 }))).toBe(
      CHECK_VIOLATION,
    );
    expect(
      await pgErrorCode(
        db.insert(activitySubmission).values({ ...base, version: 1, status: "submitted" }),
      ),
    ).toBe(CHECK_VIOLATION);
  });

  it("survives its planting being deleted", async () => {
    const { school, insert } = await setup();
    const activity = await activityIn(insert);
    const submission = await recordSubmission({
      activityId: activity.id,
      studentUserId: school.student.userId,
      plantingId: school.tomato.id,
    });

    await db.delete(planting).where(eq(planting.id, school.tomato.id));

    const [kept] = await db
      .select()
      .from(activitySubmission)
      .where(eq(activitySubmission.id, submission.id));
    expect(kept).toMatchObject({ plantingId: null, status: "submitted" });
  });
});
