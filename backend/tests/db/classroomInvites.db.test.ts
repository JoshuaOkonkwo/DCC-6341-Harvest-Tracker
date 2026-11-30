import { and, eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import {
  classroomMembership,
  organizationInvite,
  rateLimitCounter,
} from "../../src/db/schema/index.js";
import { findBuiltInRole } from "../../src/repositories/resourceRoleRepository.js";
import {
  createClassroomInvite,
  listInvitesOfClassroom,
  revokeClassroomInvite,
} from "../../src/services/classroomInviteService.js";
import {
  addClassroomMembers,
  changeClassroom,
  createClassroom,
  getClassroom,
  listOrganizationClassrooms,
} from "../../src/services/classroomService.js";
import {
  createOrganizationInvite,
  listOrganizationInvites,
  lookUpOrganizationInvite,
  redeemOrganizationInvite,
  revokeOrganizationInvite,
} from "../../src/services/organizationInviteService.js";
import { changeMemberRole, removeMember } from "../../src/services/organizationMemberService.js";
import { errorMessage, errorStatus } from "./support/errors.js";
import { createFixtures } from "./support/fixtures.js";

const fixtures = createFixtures();
afterEach(() => fixtures.cleanup());

const PAGE = { limit: 20 };
const DAY = 24 * 60 * 60 * 1000;
const DEAD_INVITE = "This invite isn't valid or has expired.";
const ARCHIVED = "This class is archived.";
const INVITES_DENIED = "Only this class's educators and Managers can manage its invites.";

async function roleId(name: string) {
  const role = await findBuiltInRole(db, name);
  if (!role) throw new Error(`Built-in role ${name} is missing`);
  return role.id;
}

// An educational school: the owner, a teacher who is Biology's educator, a teacher who isn't, a
// student already in Biology, a member in no class who will join, and someone outside. The teacher
// has made a Biology code.
async function school(options: { maxUses?: number } = {}) {
  const owner = await fixtures.user("Maya", "Lopez");
  const { organization } = await fixtures.organizationWithManager(owner, {
    organizationType: "educational",
  });
  const member = async (first: string, roleName: string) => {
    const userId = await fixtures.user(first, "Test");
    const membership = await fixtures.member(organization.id, userId, roleName);
    return { userId, membershipId: membership.id };
  };
  const teacher = await member("Tess", "Contributor");
  const otherTeacher = await member("Otto", "Contributor");
  const student = await member("Stu", "Viewer");
  const joiner = await member("Jo", "Viewer");
  const outsider = await fixtures.user("Sue", "Stranger");
  const biology = await createClassroom(owner, organization.id, {
    name: "Biology",
    sectionLabel: "Period 2",
  });
  await addClassroomMembers(owner, biology.id, {
    role: "educator",
    organizationMembershipIds: [teacher.membershipId],
  });
  await addClassroomMembers(owner, biology.id, {
    role: "student",
    organizationMembershipIds: [student.membershipId],
  });
  const invite = await createClassroomInvite(teacher.userId, biology.id, {
    maxUses: options.maxUses,
  });
  return { organization, owner, teacher, otherTeacher, student, joiner, outsider, biology, invite };
}

async function useCount(inviteId: string) {
  const [row] = await db
    .select({ useCount: organizationInvite.useCount })
    .from(organizationInvite)
    .where(eq(organizationInvite.id, inviteId));
  return row?.useCount;
}

async function classRolesOf(classroomId: string, organizationMembershipId: string) {
  const rows = await db
    .select({ role: classroomMembership.role })
    .from(classroomMembership)
    .where(
      and(
        eq(classroomMembership.classroomId, classroomId),
        eq(classroomMembership.organizationMembershipId, organizationMembershipId),
      ),
    );
  return rows.map((row) => row.role);
}

async function attemptsUsed(userId: string) {
  const [row] = await db
    .select({ attempts: rateLimitCounter.attempts })
    .from(rateLimitCounter)
    .where(and(eq(rateLimitCounter.userId, userId), eq(rateLimitCounter.action, "invite-code")));
  return row?.attempts ?? 0;
}

async function setInvite(inviteId: string, values: { expiresAt?: Date; revokedAt?: Date }) {
  await db.update(organizationInvite).set(values).where(eq(organizationInvite.id, inviteId));
}

describe("createClassroomInvite", () => {
  it("makes a 7-day student code for the class, with no role", async () => {
    const { organization, biology, teacher } = await school();
    const before = Date.now();

    const invite = await createClassroomInvite(teacher.userId, biology.id, { maxUses: 30 });

    expect(invite.token).toMatch(/^[A-HJ-NP-Z2-9]{10}$/);
    expect(invite).toMatchObject({
      organizationId: organization.id,
      classroomId: biology.id,
      maxUses: 30,
      useCount: 0,
      revokedAt: null,
      createdByUserId: teacher.userId,
    });
    expect(invite).not.toHaveProperty("resourceRoleId");
    const lifetime = (invite.expiresAt?.getTime() ?? 0) - before;
    expect(lifetime).toBeGreaterThan(7 * DAY - 60_000);
    expect(lifetime).toBeLessThan(7 * DAY + 60_000);
  });

  it("can make a code that never expires", async () => {
    const { biology, teacher } = await school();

    const invite = await createClassroomInvite(teacher.userId, biology.id, { expiresIn: "never" });

    expect(invite.expiresAt).toBeNull();
  });

  it("lets a Manager make one for any class", async () => {
    const { biology, owner } = await school();

    const invite = await createClassroomInvite(owner, biology.id, {});

    expect(invite.classroomId).toBe(biology.id);
  });

  it("refuses people who can't add students, and hides the class from those who can't see it", async () => {
    const { biology, otherTeacher, student, joiner, outsider } = await school();
    const create = (userId: string) => createClassroomInvite(userId, biology.id, {});

    expect(await errorStatus(create(otherTeacher.userId))).toBe(403);
    expect(await errorMessage(create(student.userId))).toBe(INVITES_DENIED);
    expect(await errorMessage(create(joiner.userId))).toBe("Classroom not found.");
    expect(await errorStatus(create(outsider))).toBe(404);
  });

  it("refuses an educator who can no longer teach", async () => {
    const { owner, biology, teacher } = await school();
    await changeMemberRole(owner, teacher.membershipId, await roleId("Viewer"));

    expect(await errorStatus(createClassroomInvite(teacher.userId, biology.id, {}))).toBe(403);
  });

  it("refuses an archived class", async () => {
    const { biology, teacher } = await school();
    await changeClassroom(teacher.userId, biology.id, { status: "archived" });

    expect(await errorMessage(createClassroomInvite(teacher.userId, biology.id, {}))).toBe(
      ARCHIVED,
    );
  });
});

describe("listInvitesOfClassroom", () => {
  it("lists the class's own codes, newest first, with revoked ones only when asked", async () => {
    const { organization, owner, biology, teacher, invite } = await school();
    const newer = await createClassroomInvite(teacher.userId, biology.id, {});
    await revokeClassroomInvite(teacher.userId, biology.id, invite.id);
    const chemistry = await createClassroom(owner, organization.id, { name: "Chemistry" });
    await createClassroomInvite(owner, chemistry.id, {});
    await createOrganizationInvite(owner, organization.id, {
      resourceRoleId: await roleId("Viewer"),
    });

    const { items } = await listInvitesOfClassroom(teacher.userId, biology.id, {
      ...PAGE,
      all: true,
    });
    const working = await listInvitesOfClassroom(teacher.userId, biology.id, PAGE);

    expect(items.map((item) => item.id)).toEqual([newer.id, invite.id]);
    expect(items[1]?.revokedAt).toBeInstanceOf(Date);
    expect(working.items.map((item) => item.id)).toEqual([newer.id]);
  });

  it("keeps class codes out of the organization's invite list", async () => {
    const { organization, owner } = await school();

    const { items } = await listOrganizationInvites(owner, organization.id, PAGE);

    expect(items).toEqual([]);
  });

  it("is only for the class's educators and Managers", async () => {
    const { biology, otherTeacher, student } = await school();

    expect(await errorStatus(listInvitesOfClassroom(otherTeacher.userId, biology.id, PAGE))).toBe(
      403,
    );
    expect(await errorStatus(listInvitesOfClassroom(student.userId, biology.id, PAGE))).toBe(403);
  });
});

describe("revokeClassroomInvite", () => {
  it("stops the code working", async () => {
    const { biology, teacher, joiner, invite } = await school();

    const revoked = await revokeClassroomInvite(teacher.userId, biology.id, invite.id);

    expect(revoked.revokedAt).toBeInstanceOf(Date);
    expect(await errorMessage(redeemOrganizationInvite(joiner.userId, invite.token))).toBe(
      DEAD_INVITE,
    );
  });

  it("only revokes the class's own codes", async () => {
    const { organization, owner, biology, invite } = await school();
    const chemistry = await createClassroom(owner, organization.id, { name: "Chemistry" });
    const organizationCode = await createOrganizationInvite(owner, organization.id, {
      resourceRoleId: await roleId("Viewer"),
    });

    expect(await errorStatus(revokeClassroomInvite(owner, chemistry.id, invite.id))).toBe(404);
    expect(await errorStatus(revokeClassroomInvite(owner, biology.id, organizationCode.id))).toBe(
      404,
    );
    // Nor can a class code be revoked as the organization's.
    expect(await errorStatus(revokeOrganizationInvite(owner, invite.id))).toBe(404);
    expect(await useCount(invite.id)).toBe(0);
  });

  it("is only for the class's educators and Managers", async () => {
    const { biology, student, invite } = await school();

    expect(await errorStatus(revokeClassroomInvite(student.userId, biology.id, invite.id))).toBe(
      403,
    );
  });
});

describe("looking up a class code", () => {
  it("shows the class and its educators without joining or using it up", async () => {
    const { organization, biology, joiner, invite } = await school();

    const found = await lookUpOrganizationInvite(joiner.userId, invite.token);

    expect(found).toEqual({
      kind: "classroom",
      organizationId: organization.id,
      organizationName: organization.name,
      classroomId: biology.id,
      classroomName: "Biology",
      sectionLabel: "Period 2",
      color: "green",
      logoUrl: null,
      educators: [
        { firstName: "Maya", lastName: "Lopez" },
        { firstName: "Tess", lastName: "Test" },
      ],
      alreadyMember: false,
    });
    expect(await useCount(invite.id)).toBe(0);
    expect(await classRolesOf(biology.id, joiner.membershipId)).toEqual([]);
  });

  it("says when the person is already in the class, as a student or an educator", async () => {
    const { student, teacher, invite } = await school();

    expect(await lookUpOrganizationInvite(student.userId, invite.token)).toMatchObject({
      alreadyMember: true,
    });
    expect(await lookUpOrganizationInvite(teacher.userId, invite.token)).toMatchObject({
      alreadyMember: true,
    });
  });

  it("tells someone outside the organization to join it first", async () => {
    const { organization, outsider, invite } = await school();

    const lookup = lookUpOrganizationInvite(outsider, invite.token);

    expect(await errorStatus(lookup)).toBe(403);
    expect(await errorMessage(lookUpOrganizationInvite(outsider, invite.token))).toBe(
      `Join ${organization.name} before joining this class.`,
    );
  });

  it("says when the class is archived", async () => {
    const { biology, teacher, joiner, invite } = await school();
    await changeClassroom(teacher.userId, biology.id, { status: "archived" });

    expect(await errorMessage(lookUpOrganizationInvite(joiner.userId, invite.token))).toBe(
      ARCHIVED,
    );
  });
});

describe("redeeming a class code", () => {
  it("makes the person a student of the class and uses the code", async () => {
    const { organization, biology, joiner, invite } = await school();

    const { membership, joined } = await redeemOrganizationInvite(joiner.userId, invite.token);

    expect(joined).toBe(true);
    expect(membership).toEqual({
      kind: "classroom",
      organizationId: organization.id,
      classroomId: biology.id,
      role: "student",
    });
    expect(await classRolesOf(biology.id, joiner.membershipId)).toEqual(["student"]);
    expect(await useCount(invite.id)).toBe(1);
    const mine = await listOrganizationClassrooms(joiner.userId, organization.id, {
      scope: "mine",
      ...PAGE,
    });
    expect(mine.items.map((item) => item.id)).toEqual([biology.id]);
    expect((await getClassroom(joiner.userId, biology.id)).myRole).toBe("student");
  });

  it("leaves a student or an educator already in the class as they are, without using the code", async () => {
    const { biology, student, teacher, invite } = await school();

    const asStudent = await redeemOrganizationInvite(student.userId, invite.token);
    const asEducator = await redeemOrganizationInvite(teacher.userId, invite.token);

    expect([asStudent.joined, asEducator.joined]).toEqual([false, false]);
    expect(asEducator.membership).toMatchObject({ kind: "classroom", role: "educator" });
    expect(await classRolesOf(biology.id, teacher.membershipId)).toEqual(["educator"]);
    expect(await useCount(invite.id)).toBe(0);
  });

  it("doesn't put the same person in twice when they join twice at once", async () => {
    const { biology, joiner, invite } = await school();

    const results = await Promise.all([
      redeemOrganizationInvite(joiner.userId, invite.token),
      redeemOrganizationInvite(joiner.userId, invite.token),
    ]);

    expect(results.filter((result) => result.joined)).toHaveLength(1);
    expect(await classRolesOf(biology.id, joiner.membershipId)).toEqual(["student"]);
    expect(await useCount(invite.id)).toBe(1);
  });

  it("lets only one person take a code's last use", async () => {
    const { organization, joiner, invite } = await school({ maxUses: 1 });
    const otherId = await fixtures.user("Lee", "Park");
    await fixtures.member(organization.id, otherId, "Viewer");

    const results = await Promise.allSettled([
      redeemOrganizationInvite(joiner.userId, invite.token),
      redeemOrganizationInvite(otherId, invite.token),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(await useCount(invite.id)).toBe(1);
  });

  it("never joins anyone to the organization, and refuses those outside it", async () => {
    const { organization, outsider, invite } = await school();

    const redeem = redeemOrganizationInvite(outsider, invite.token);

    expect(await errorMessage(redeem)).toBe(`Join ${organization.name} before joining this class.`);
    const rows = await db.query.organizationMembership.findMany({
      where: (m, { eq: equals, and: both }) =>
        both(equals(m.organizationId, organization.id), equals(m.userId, outsider)),
    });
    expect(rows).toEqual([]);
    expect(await useCount(invite.id)).toBe(0);
  });

  it("refuses someone only invited to the organization, or removed from it", async () => {
    const { organization, owner, joiner, invite } = await school();
    const invitedId = await fixtures.user("Ivy", "Invited");
    await fixtures.member(organization.id, invitedId, "Viewer", "invited");
    await removeMember(owner, joiner.membershipId);

    expect(await errorStatus(redeemOrganizationInvite(invitedId, invite.token))).toBe(403);
    expect(await errorStatus(redeemOrganizationInvite(joiner.userId, invite.token))).toBe(403);
  });

  it("refuses an archived class, and works again once it's brought back", async () => {
    const { biology, teacher, joiner, invite } = await school();
    await changeClassroom(teacher.userId, biology.id, { status: "archived" });

    const archived = redeemOrganizationInvite(joiner.userId, invite.token);
    expect(await errorStatus(archived)).toBe(409);
    expect(await useCount(invite.id)).toBe(0);

    await changeClassroom(teacher.userId, biology.id, { status: "active" });
    expect((await redeemOrganizationInvite(joiner.userId, invite.token)).joined).toBe(true);
  });

  it("refuses an expired, revoked, or used-up code with the same answer", async () => {
    const { organization, biology, teacher, joiner, student } = await school();
    const expired = await createClassroomInvite(teacher.userId, biology.id, {});
    await setInvite(expired.id, { expiresAt: new Date(Date.now() - 1000) });
    const revoked = await createClassroomInvite(teacher.userId, biology.id, {});
    await setInvite(revoked.id, { revokedAt: new Date() });
    const usedUp = await createClassroomInvite(teacher.userId, biology.id, { maxUses: 1 });
    const otherId = await fixtures.user("Lee", "Park");
    await fixtures.member(organization.id, otherId, "Viewer");
    await redeemOrganizationInvite(otherId, usedUp.token);

    for (const invite of [expired, revoked, usedUp]) {
      expect(await errorMessage(redeemOrganizationInvite(joiner.userId, invite.token))).toBe(
        DEAD_INVITE,
      );
    }
    expect(await classRolesOf(biology.id, joiner.membershipId)).toEqual([]);
    // A student already in it is told the code is dead too, rather than learning anything more.
    expect(await errorStatus(lookUpOrganizationInvite(student.userId, revoked.token))).toBe(404);
  });

  it("counts a dead code against the wrong-code limit, but not a refusal of a working one", async () => {
    const { biology, teacher, outsider, invite } = await school();
    const revoked = await createClassroomInvite(teacher.userId, biology.id, {});
    await setInvite(revoked.id, { revokedAt: new Date() });

    await errorStatus(redeemOrganizationInvite(outsider, invite.token));
    expect(await attemptsUsed(outsider)).toBe(0);
    await errorStatus(redeemOrganizationInvite(outsider, revoked.token));
    expect(await attemptsUsed(outsider)).toBe(1);
  });
});
