import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import {
  classroom,
  classroomGarden,
  classroomMembership,
  garden,
  organization,
} from "../../src/db/schema/index.js";
import { createFixtures } from "./support/fixtures.js";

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

// An educational organization with a class, a student in it, and a garden it uses.
async function setup() {
  const managerId = await fixtures.user("Maya", "Lopez");
  const { organization: org, managerMembership } = await fixtures.organizationWithManager(
    managerId,
    { organizationType: "educational" },
  );
  const [created] = await db
    .insert(classroom)
    .values({ organizationId: org.id, name: "Biology", createdByUserId: managerId })
    .returning();
  if (!created) throw new Error("Failed to create test classroom");
  const studentId = await fixtures.user("Stu", "Dent");
  const studentMembership = await fixtures.member(org.id, studentId, "Viewer");
  await db.insert(classroomMembership).values([
    { classroomId: created.id, organizationMembershipId: managerMembership.id, role: "educator" },
    { classroomId: created.id, organizationMembershipId: studentMembership.id, role: "student" },
  ]);
  const used = await fixtures.organizationGarden(org.id, managerId);
  await db
    .insert(classroomGarden)
    .values({ classroomId: created.id, gardenId: used.id, addedByUserId: managerId });
  return { org, managerId, classroom: created, studentMembership, garden: used };
}

async function membershipsOf(classroomId: string) {
  return db
    .select()
    .from(classroomMembership)
    .where(eq(classroomMembership.classroomId, classroomId));
}

async function gardensOf(classroomId: string) {
  return db.select().from(classroomGarden).where(eq(classroomGarden.classroomId, classroomId));
}

describe("classroom tables", () => {
  it("start a class green and active", async () => {
    const { classroom: created } = await setup();

    expect([created.color, created.status, created.archivedAt]).toEqual(["green", "active", null]);
  });

  it("keep status and archived_at in step", async () => {
    const { classroom: created } = await setup();
    const update = (values: { status: "active" | "archived"; archivedAt: Date | null }) =>
      db.update(classroom).set(values).where(eq(classroom.id, created.id));

    expect(await pgErrorCode(update({ status: "archived", archivedAt: null }))).toBe("23514");
    expect(await pgErrorCode(update({ status: "active", archivedAt: new Date() }))).toBe("23514");
    await update({ status: "archived", archivedAt: new Date() });
  });

  it("put a member in a class only once", async () => {
    const { classroom: created, studentMembership } = await setup();

    const again = db.insert(classroomMembership).values({
      classroomId: created.id,
      organizationMembershipId: studentMembership.id,
      role: "educator",
    });

    expect(await pgErrorCode(again)).toBe("23505");
  });

  it("list a garden on a class only once", async () => {
    const { classroom: created, garden: used, managerId } = await setup();

    const again = db
      .insert(classroomGarden)
      .values({ classroomId: created.id, gardenId: used.id, addedByUserId: managerId });

    expect(await pgErrorCode(again)).toBe("23505");
  });

  it("take a deleted garden off its classes", async () => {
    const { classroom: created, garden: used } = await setup();

    await db.delete(garden).where(eq(garden.id, used.id));

    expect(await gardensOf(created.id)).toEqual([]);
    expect(await membershipsOf(created.id)).toHaveLength(2);
  });

  it("remove a deleted class's members and gardens", async () => {
    const { classroom: created } = await setup();

    await db.delete(classroom).where(eq(classroom.id, created.id));

    expect(await membershipsOf(created.id)).toEqual([]);
    expect(await gardensOf(created.id)).toEqual([]);
  });

  it("remove an organization's classes with it", async () => {
    const { org, classroom: created, garden: used } = await setup();

    await db.delete(garden).where(eq(garden.id, used.id));
    await db.delete(organization).where(eq(organization.id, org.id));

    expect(await db.select().from(classroom).where(eq(classroom.id, created.id))).toEqual([]);
  });
});
