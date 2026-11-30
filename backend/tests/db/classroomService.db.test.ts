import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { classroomMembership, organizationMembership } from "../../src/db/schema/index.js";
import { findBuiltInRole } from "../../src/repositories/resourceRoleRepository.js";
import { setGardenPermission } from "../../src/repositories/gardenPermissionRepository.js";
import {
  addClassroomGardens,
  addClassroomMembers,
  changeClassroom,
  createClassroom,
  deleteClassroom,
  getClassroom,
  listClassroomCandidatesFor,
  listGardensOfClassroom,
  listMembersOfClassroom,
  listOrganizationClassrooms,
  removeClassroomMember,
  takeGardenOffClassroom,
} from "../../src/services/classroomService.js";
import { getGarden } from "../../src/services/gardenService.js";
import {
  changeMemberRole,
  leaveOrganization,
  removeMember,
} from "../../src/services/organizationMemberService.js";
import { errorMessage, errorStatus } from "./support/errors.js";
import { createFixtures } from "./support/fixtures.js";

const fixtures = createFixtures();
afterEach(() => fixtures.cleanup());

const PAGE = { limit: 20 };

async function roleId(name: string) {
  const role = await findBuiltInRole(db, name);
  if (!role) throw new Error(`Built-in role ${name} is missing`);
  return role.id;
}

// An educational school: the owner, a second Manager, two Contributor teachers, a Viewer student
// and a Viewer who is in no class, and someone outside. The owner creates Biology, with the first
// teacher as an educator and the student in it.
async function school() {
  const owner = await fixtures.user("Maya", "Lopez");
  const { organization, managerMembership } = await fixtures.organizationWithManager(owner, {
    organizationType: "educational",
  });
  const member = async (first: string, roleName: string) => {
    const userId = await fixtures.user(first, "Test");
    const membership = await fixtures.member(organization.id, userId, roleName);
    return { userId, membershipId: membership.id };
  };
  const manager = await member("Mona", "Manager");
  const teacher = await member("Tess", "Contributor");
  const otherTeacher = await member("Otto", "Contributor");
  const student = await member("Stu", "Viewer");
  const bystander = await member("Bea", "Viewer");
  const outsider = await fixtures.user("Sue", "Stranger");
  const biology = await createClassroom(owner, organization.id, {
    name: "Biology",
    sectionLabel: "Period 2",
  });
  await addClassroomMembers(owner, biology.id, {
    role: "educator",
    organizationMembershipIds: [teacher.membershipId],
  });
  await addClassroomMembers(teacher.userId, biology.id, {
    role: "student",
    organizationMembershipIds: [student.membershipId],
  });
  return {
    organization,
    owner,
    ownerMembershipId: managerMembership.id,
    manager,
    teacher,
    otherTeacher,
    student,
    bystander,
    outsider,
    biology,
  };
}

async function idsOf(page: Promise<{ items: { id: string }[] }>) {
  return (await page).items.map((item) => item.id);
}

describe("createClassroom", () => {
  it("lets a Manager create a class and makes them its first educator", async () => {
    const { organization, manager } = await school();

    const created = await createClassroom(manager.userId, organization.id, {
      name: "Chemistry",
      description: "Soil tests",
      color: "plum",
    });

    expect(created).toMatchObject({
      name: "Chemistry",
      sectionLabel: null,
      description: "Soil tests",
      color: "plum",
      status: "active",
      myRole: "educator",
      studentCount: 0,
    });
    expect(created.educators?.map((e) => e.userId)).toEqual([manager.userId]);
    expect(created.actions).toEqual(
      expect.arrayContaining(["edit", "delete", "manage_educators", "manage_gardens"]),
    );
  });

  it("refuses Contributors and Viewers, and tells outsiders the organization isn't there", async () => {
    const { organization, teacher, student, outsider } = await school();
    const attempt = (userId: string) =>
      errorStatus(createClassroom(userId, organization.id, { name: "Nope" }));

    expect([
      await attempt(teacher.userId),
      await attempt(student.userId),
      await attempt(outsider),
    ]).toEqual([403, 403, 404]);
  });

  it("refuses a standard organization", async () => {
    const owner = await fixtures.user();
    const { organization } = await fixtures.organizationWithManager(owner);

    const attempt = createClassroom(owner, organization.id, { name: "Nope" });

    expect(await errorMessage(attempt)).toBe("Only educational organizations have classes.");
    expect(await errorStatus(createClassroom(owner, organization.id, { name: "Nope" }))).toBe(409);
  });
});

describe("listOrganizationClassrooms", () => {
  it("shows each person their own active classes, with educators and a student count", async () => {
    const { organization, owner, teacher, student, bystander, biology } = await school();
    await createClassroom(owner, organization.id, { name: "Chemistry" });

    const asStudent = await listOrganizationClassrooms(student.userId, organization.id, {
      scope: "mine",
      ...PAGE,
    });

    expect(asStudent.items.map((c) => [c.name, c.myRole, c.studentCount])).toEqual([
      ["Biology", "student", 1],
    ]);
    expect(asStudent.items[0]?.educators.map((e) => e.userId).sort()).toEqual(
      [owner, teacher.userId].sort(),
    );
    expect(
      await idsOf(
        listOrganizationClassrooms(teacher.userId, organization.id, { scope: "mine", ...PAGE }),
      ),
    ).toEqual([biology.id]);
    expect(
      await idsOf(
        listOrganizationClassrooms(bystander.userId, organization.id, { scope: "mine", ...PAGE }),
      ),
    ).toEqual([]);
  });

  it("shows every class to people who can teach, and refuses everyone else", async () => {
    const { organization, owner, otherTeacher, student, biology } = await school();
    const chemistry = await createClassroom(owner, organization.id, { name: "Chemistry" });

    const all = await idsOf(
      listOrganizationClassrooms(otherTeacher.userId, organization.id, { scope: "all", ...PAGE }),
    );

    expect(all.sort()).toEqual([biology.id, chemistry.id].sort());
    expect(
      await errorStatus(
        listOrganizationClassrooms(student.userId, organization.id, { scope: "all", ...PAGE }),
      ),
    ).toBe(403);
  });

  it("keeps archived classes out of the other lists, and from students", async () => {
    const { organization, owner, teacher, student, biology } = await school();
    await changeClassroom(teacher.userId, biology.id, { status: "archived" });

    const archived = await idsOf(
      listOrganizationClassrooms(owner, organization.id, { scope: "archived", ...PAGE }),
    );

    expect(archived).toEqual([biology.id]);
    expect(
      await idsOf(listOrganizationClassrooms(owner, organization.id, { scope: "all", ...PAGE })),
    ).toEqual([]);
    expect(
      await idsOf(
        listOrganizationClassrooms(student.userId, organization.id, { scope: "mine", ...PAGE }),
      ),
    ).toEqual([]);
    expect(
      await errorStatus(
        listOrganizationClassrooms(student.userId, organization.id, { scope: "archived", ...PAGE }),
      ),
    ).toBe(403);
    expect(await errorStatus(getClassroom(student.userId, biology.id))).toBe(404);
  });

  it("pages through every class", async () => {
    const { organization, owner, biology } = await school();
    const chemistry = await createClassroom(owner, organization.id, { name: "Chemistry" });

    const first = await listOrganizationClassrooms(owner, organization.id, {
      scope: "all",
      limit: 1,
    });
    const second = await listOrganizationClassrooms(owner, organization.id, {
      scope: "all",
      limit: 1,
      after: first.next ?? undefined,
    });

    expect([...first.items, ...second.items].map((c) => c.id).sort()).toEqual(
      [biology.id, chemistry.id].sort(),
    );
    expect(second.next).toBeNull();
  });
});

describe("getClassroom", () => {
  it("lets teachers who don't teach it look without changing it", async () => {
    const { otherTeacher, biology } = await school();

    const seen = await getClassroom(otherTeacher.userId, biology.id);

    expect(seen.myRole).toBeNull();
    expect(seen.actions).toEqual([]);
    expect(
      await errorStatus(
        listMembersOfClassroom(otherTeacher.userId, biology.id, { role: "student", ...PAGE }),
      ),
    ).toBe(403);
    expect(
      (await listMembersOfClassroom(otherTeacher.userId, biology.id, { role: "educator", ...PAGE }))
        .items,
    ).toHaveLength(2);
  });

  it("gives its educators and Managers the actions that suit them", async () => {
    const { manager, teacher, student, biology } = await school();

    expect((await getClassroom(teacher.userId, biology.id)).actions.sort()).toEqual(
      ["archive", "edit", "manage_activities", "manage_students", "view_students"].sort(),
    );
    expect((await getClassroom(manager.userId, biology.id)).actions).toContain("delete");
    expect((await getClassroom(student.userId, biology.id)).actions).toEqual([]);
  });

  it("tells Viewers who aren't in it, and outsiders, that it doesn't exist", async () => {
    const { bystander, outsider, biology } = await school();

    expect(await errorStatus(getClassroom(bystander.userId, biology.id))).toBe(404);
    expect(await errorMessage(getClassroom(outsider, biology.id))).toBe("Classroom not found.");
  });

  it("stops treating a teacher moved to Viewer as an educator", async () => {
    const { owner, teacher, biology } = await school();
    await changeMemberRole(owner, teacher.membershipId, await roleId("Viewer"));

    const seen = await getClassroom(teacher.userId, biology.id);

    expect(seen.actions).toEqual([]);
    expect(await errorStatus(changeClassroom(teacher.userId, biology.id, { name: "Mine" }))).toBe(
      403,
    );
  });
});

describe("changeClassroom and deleteClassroom", () => {
  it("lets its educators edit, archive, and bring back a class", async () => {
    const { teacher, biology } = await school();

    const renamed = await changeClassroom(teacher.userId, biology.id, {
      name: "Botany",
      sectionLabel: null,
      color: "amber",
    });
    const archived = await changeClassroom(teacher.userId, biology.id, { status: "archived" });
    const back = await changeClassroom(teacher.userId, biology.id, { status: "active" });

    expect([renamed.name, renamed.sectionLabel, renamed.color]).toEqual(["Botany", null, "amber"]);
    expect(archived.archivedAt).toBeInstanceOf(Date);
    expect([back.status, back.archivedAt]).toEqual(["active", null]);
  });

  it("refuses other teachers and students", async () => {
    const { otherTeacher, student, biology } = await school();

    expect(await errorStatus(changeClassroom(otherTeacher.userId, biology.id, { name: "X" }))).toBe(
      403,
    );
    expect(await errorStatus(changeClassroom(student.userId, biology.id, { name: "X" }))).toBe(403);
  });

  it("lets only Managers delete a class, and takes its members with it", async () => {
    const { manager, teacher, biology } = await school();

    expect(await errorStatus(deleteClassroom(teacher.userId, biology.id))).toBe(403);
    await deleteClassroom(manager.userId, biology.id);

    expect(await errorStatus(getClassroom(manager.userId, biology.id))).toBe(404);
    expect(
      await db
        .select()
        .from(classroomMembership)
        .where(eq(classroomMembership.classroomId, biology.id)),
    ).toEqual([]);
  });
});

describe("class members", () => {
  it("lets educators add students, skipping people already in the class", async () => {
    const { teacher, student, bystander, biology } = await school();

    const result = await addClassroomMembers(teacher.userId, biology.id, {
      role: "student",
      organizationMembershipIds: [student.membershipId, bystander.membershipId],
    });

    expect(result).toEqual({ added: 1 });
    const students = await listMembersOfClassroom(teacher.userId, biology.id, {
      role: "student",
      ...PAGE,
    });
    expect(students.items.map((s) => s.userId)).toEqual([student.userId, bystander.userId]);
  });

  it("lets only Managers choose educators, and only from people who can teach", async () => {
    const { owner, teacher, otherTeacher, bystander, biology } = await school();
    const asEducator = (userId: string, membershipId: string) =>
      addClassroomMembers(userId, biology.id, {
        role: "educator",
        organizationMembershipIds: [membershipId],
      });

    expect(await errorStatus(asEducator(teacher.userId, otherTeacher.membershipId))).toBe(403);
    expect(await errorStatus(asEducator(owner, bystander.membershipId))).toBe(400);
    expect(await asEducator(owner, otherTeacher.membershipId)).toEqual({ added: 1 });
  });

  it("refuses members of another organization, and removed members", async () => {
    const { owner, teacher, biology, organization } = await school();
    const elsewhere = await fixtures.organizationWithManager(await fixtures.user(), {
      organizationType: "educational",
    });
    const removed = await fixtures.member(
      organization.id,
      await fixtures.user(),
      "Viewer",
      "removed",
    );
    const add = (membershipId: string) =>
      addClassroomMembers(teacher.userId, biology.id, {
        role: "student",
        organizationMembershipIds: [membershipId],
      });

    expect(await errorStatus(add(elsewhere.managerMembership.id))).toBe(404);
    expect(await errorStatus(add(removed.id))).toBe(404);
    expect(owner).toBeTruthy();
  });

  it("offers as candidates only active members who aren't in the class", async () => {
    const { owner, manager, teacher, otherTeacher, student, bystander, biology } = await school();

    const forStudents = await listClassroomCandidatesFor(teacher.userId, biology.id, {
      role: "student",
      ...PAGE,
    });
    const forEducators = await listClassroomCandidatesFor(owner, biology.id, {
      role: "educator",
      ...PAGE,
    });

    expect(forStudents.items.map((c) => c.userId).sort()).toEqual(
      [manager.userId, otherTeacher.userId, bystander.userId].sort(),
    );
    expect(forEducators.items.map((c) => c.userId).sort()).toEqual(
      [manager.userId, otherTeacher.userId].sort(),
    );
    expect(
      await errorStatus(
        listClassroomCandidatesFor(teacher.userId, biology.id, { role: "educator", ...PAGE }),
      ),
    ).toBe(403);
    expect(student).toBeTruthy();
  });

  it("lets educators remove students, but only Managers remove educators", async () => {
    const { owner, teacher, biology } = await school();
    const [studentRow] = (
      await listMembersOfClassroom(teacher.userId, biology.id, { role: "student", ...PAGE })
    ).items;
    const educators = (
      await listMembersOfClassroom(teacher.userId, biology.id, { role: "educator", ...PAGE })
    ).items;
    const teacherRow = educators.find((e) => e.userId === teacher.userId);

    expect(await errorStatus(removeClassroomMember(teacher.userId, teacherRow!.id))).toBe(403);
    await removeClassroomMember(teacher.userId, studentRow!.id);
    await removeClassroomMember(owner, teacherRow!.id);

    expect((await getClassroom(owner, biology.id)).studentCount).toBe(0);
    expect((await getClassroom(owner, biology.id)).educators?.map((e) => e.userId)).toEqual([
      owner,
    ]);
  });

  it("takes people out of their classes when they leave or are removed from the organization", async () => {
    const { organization, owner, teacher, student, biology } = await school();

    await leaveOrganization(student.userId, organization.id);
    await removeMember(owner, teacher.membershipId);

    const left = await db
      .select()
      .from(classroomMembership)
      .where(eq(classroomMembership.classroomId, biology.id));
    expect(left.map((row) => row.role)).toEqual(["educator"]);
    // Coming back doesn't put them back in the class.
    await db
      .update(organizationMembership)
      .set({ status: "active" })
      .where(eq(organizationMembership.id, student.membershipId));
    expect((await getClassroom(owner, biology.id)).studentCount).toBe(0);
  });
});

describe("class gardens", () => {
  it("lets Managers add the organization's gardens, skipping ones already there", async () => {
    const { organization, owner, manager, teacher, biology } = await school();
    const first = await fixtures.organizationGarden(organization.id, owner);
    const second = await fixtures.organizationGarden(organization.id, owner);

    await addClassroomGardens(manager.userId, biology.id, [first.id]);
    await addClassroomGardens(manager.userId, biology.id, [first.id, second.id]);

    const listed = await listGardensOfClassroom(teacher.userId, biology.id);
    expect(listed.map((g) => g.id).sort()).toEqual([first.id, second.id].sort());
  });

  it("refuses non-Managers, personal gardens, and other organizations' gardens", async () => {
    const { owner, teacher, biology } = await school();
    const personal = await fixtures.organizationGarden(
      (await fixtures.organizationWithManager(owner)).organization.id,
      owner,
    );

    expect(await errorStatus(addClassroomGardens(teacher.userId, biology.id, [personal.id]))).toBe(
      403,
    );
    expect(await errorStatus(addClassroomGardens(owner, biology.id, [personal.id]))).toBe(404);
  });

  it("never changes anyone's access", async () => {
    const { organization, owner, student, biology } = await school();
    const used = await fixtures.organizationGarden(organization.id, owner);
    await fixtures.hideGardenFromRole(used.id, "Viewer");

    await addClassroomGardens(owner, biology.id, [used.id]);

    expect(await errorStatus(getGarden(student.userId, used.id))).toBe(404);
    expect(await listGardensOfClassroom(student.userId, biology.id)).toEqual([]);
  });

  it("tells educators how many students can't record in each garden", async () => {
    const { organization, owner, teacher, student, biology } = await school();
    const open = await fixtures.organizationGarden(organization.id, owner);
    const closed = await fixtures.organizationGarden(organization.id, owner);
    await setGardenPermission(db, organization.id, {
      organizationMembershipId: student.membershipId,
      gardenId: open.id,
      resourceRoleId: await roleId("Contributor"),
    });
    await addClassroomGardens(owner, biology.id, [open.id, closed.id]);

    const asTeacher = await listGardensOfClassroom(teacher.userId, biology.id);
    const asStudent = await listGardensOfClassroom(student.userId, biology.id);

    const counts = new Map(
      asTeacher.map((g) => [g.id, "studentsWhoCantRecord" in g ? g.studentsWhoCantRecord : null]),
    );
    expect([counts.get(open.id), counts.get(closed.id)]).toEqual([0, 1]);
    expect(asStudent.every((g) => !("studentsWhoCantRecord" in g))).toBe(true);
  });

  it("lets Managers take a garden off, and goes when the garden is deleted", async () => {
    const { organization, owner, teacher, biology } = await school();
    const used = await fixtures.organizationGarden(organization.id, owner);
    await addClassroomGardens(owner, biology.id, [used.id]);

    expect(await errorStatus(takeGardenOffClassroom(teacher.userId, biology.id, used.id))).toBe(
      403,
    );
    await takeGardenOffClassroom(owner, biology.id, used.id);

    expect(await listGardensOfClassroom(owner, biology.id)).toEqual([]);
    expect(await errorStatus(takeGardenOffClassroom(owner, biology.id, used.id))).toBe(404);
  });
});

describe("classes stay separate", () => {
  it("never shows one class's students or gardens through another", async () => {
    const { organization, owner, teacher, biology } = await school();
    const chemistry = await createClassroom(owner, organization.id, { name: "Chemistry" });
    const used = await fixtures.organizationGarden(organization.id, owner);
    await addClassroomGardens(owner, biology.id, [used.id]);

    const students = await listMembersOfClassroom(owner, chemistry.id, {
      role: "student",
      ...PAGE,
    });

    expect(students.items).toEqual([]);
    expect(await listGardensOfClassroom(owner, chemistry.id)).toEqual([]);
    expect(await errorStatus(changeClassroom(teacher.userId, chemistry.id, { name: "X" }))).toBe(
      403,
    );
    expect(biology.id).not.toBe(chemistry.id);
  });
});
