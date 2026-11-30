import { and, eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { garden, organizationInvite, rateLimitCounter } from "../../src/db/schema/index.js";
import { findMembershipByUser } from "../../src/repositories/organizationMemberRepository.js";
import { findBuiltInRole } from "../../src/repositories/resourceRoleRepository.js";
import { setGardenPermission } from "../../src/repositories/gardenPermissionRepository.js";
import { getGarden, listGardens } from "../../src/services/gardenService.js";
import {
  createOrganizationInvite,
  lookUpOrganizationInvite,
  redeemOrganizationInvite,
  revokeOrganizationInvite,
} from "../../src/services/organizationInviteService.js";
import { leaveOrganization, removeMember } from "../../src/services/organizationMemberService.js";
import { errorMessage, errorStatus } from "./support/errors.js";
import { createFixtures } from "./support/fixtures.js";

const fixtures = createFixtures();
afterEach(() => fixtures.cleanup());

const DEAD_INVITE = "This invite isn't valid or has expired.";
const UNKNOWN_CODE = "AAAAAAAAAA";

async function roleId(name: string) {
  const role = await findBuiltInRole(db, name);
  if (!role) throw new Error(`Built-in role ${name} is missing`);
  return role.id;
}

async function setup(options: { memberLimit?: number; maxUses?: number; role?: string } = {}) {
  const managerId = await fixtures.user("Maya", "Lopez");
  const { organization, managerMembership } = await fixtures.organizationWithManager(managerId, {
    memberLimit: options.memberLimit,
  });
  const invite = await createOrganizationInvite(managerId, organization.id, {
    resourceRoleId: await roleId(options.role ?? "Viewer"),
    maxUses: options.maxUses,
  });
  const joinerId = await fixtures.user("Sam", "Chen");
  return { organization, managerId, managerMembership, invite, joinerId };
}

async function useCount(inviteId: string) {
  const [row] = await db
    .select({ useCount: organizationInvite.useCount })
    .from(organizationInvite)
    .where(eq(organizationInvite.id, inviteId));
  return row?.useCount;
}

// Redeems an organization code, whose answer is always an organization membership.
async function joinOrganization(userId: string, token: string) {
  const result = await redeemOrganizationInvite(userId, token);
  if (result.membership.kind !== "organization") throw new Error("Expected an organization invite");
  return { joined: result.joined, membership: result.membership };
}

async function expireInvite(inviteId: string) {
  await db
    .update(organizationInvite)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where(eq(organizationInvite.id, inviteId));
}

async function attemptsUsed(userId: string) {
  const [row] = await db
    .select({ attempts: rateLimitCounter.attempts })
    .from(rateLimitCounter)
    .where(and(eq(rateLimitCounter.userId, userId), eq(rateLimitCounter.action, "invite-code")));
  return row?.attempts ?? 0;
}

describe("lookUpOrganizationInvite", () => {
  it("shows what the invite is for without joining or using it up", async () => {
    const { organization, invite, joinerId } = await setup();

    const found = await lookUpOrganizationInvite(joinerId, invite.token);

    expect(found).toEqual({
      kind: "organization",
      organizationId: organization.id,
      organizationName: organization.name,
      organizationType: "standard",
      logoUrl: null,
      roleName: "Viewer",
      roleCanViewGardens: true,
      alreadyMember: false,
    });
    expect(await findMembershipByUser(db, organization.id, joinerId)).toBeUndefined();
    expect(await useCount(invite.id)).toBe(0);
  });

  it("reads a code typed in lowercase with spaces and dashes", async () => {
    const { organization, invite, joinerId } = await setup();
    const typed = ` ${invite.token.slice(0, 5).toLowerCase()}-${invite.token.slice(5)} `;

    const found = await lookUpOrganizationInvite(joinerId, typed);

    expect(found.organizationId).toBe(organization.id);
  });

  it("says when the person is already a member", async () => {
    const { invite, managerId } = await setup();

    expect((await lookUpOrganizationInvite(managerId, invite.token)).alreadyMember).toBe(true);
  });

  it("says when the organization is full", async () => {
    const { invite, joinerId } = await setup({ memberLimit: 1 });

    const lookup = lookUpOrganizationInvite(joinerId, invite.token);

    expect(await errorStatus(lookup)).toBe(409);
  });

  it("doesn't call an organization full for someone already in it", async () => {
    const { invite, managerId } = await setup({ memberLimit: 1 });

    expect((await lookUpOrganizationInvite(managerId, invite.token)).alreadyMember).toBe(true);
  });

  it("gives the same answer for an unknown code and a revoked one", async () => {
    const { invite, managerId, joinerId } = await setup();
    await revokeOrganizationInvite(managerId, invite.id);

    expect(await errorMessage(lookUpOrganizationInvite(joinerId, UNKNOWN_CODE))).toBe(DEAD_INVITE);
    expect(await errorMessage(lookUpOrganizationInvite(joinerId, invite.token))).toBe(DEAD_INVITE);
  });
});

describe("redeemOrganizationInvite", () => {
  it("makes the person an active member with the invite's role and uses the invite", async () => {
    const { organization, invite, joinerId } = await setup({ role: "Manager" });

    const { membership, joined } = await joinOrganization(joinerId, invite.token);

    expect(joined).toBe(true);
    expect(membership).toMatchObject({
      organizationId: organization.id,
      userId: joinerId,
      status: "active",
      roleName: "Manager",
    });
    expect(await useCount(invite.id)).toBe(1);
  });

  it("leaves someone already in the organization as they are, without using the invite", async () => {
    const { organization, invite, managerId } = await setup();

    const { membership, joined } = await joinOrganization(managerId, invite.token);

    expect(joined).toBe(false);
    expect(membership?.roleName).toBe("Manager");
    expect(await useCount(invite.id)).toBe(0);
    const after = await findMembershipByUser(db, organization.id, managerId);
    expect(after?.roleName).toBe("Manager");
  });

  it("doesn't create a second membership when the same person joins twice at once", async () => {
    const { organization, invite, joinerId } = await setup();

    const results = await Promise.all([
      redeemOrganizationInvite(joinerId, invite.token),
      redeemOrganizationInvite(joinerId, invite.token),
    ]);

    expect(results.filter((result) => result.joined)).toHaveLength(1);
    expect(await useCount(invite.id)).toBe(1);
    const rows = await db.query.organizationMembership.findMany({
      where: (m, { eq: equals, and: both }) =>
        both(equals(m.organizationId, organization.id), equals(m.userId, joinerId)),
    });
    expect(rows).toHaveLength(1);
  });

  it("refuses an expired invite", async () => {
    const { organization, invite, joinerId } = await setup();
    await expireInvite(invite.id);

    const redeem = redeemOrganizationInvite(joinerId, invite.token);

    expect(await errorMessage(redeem)).toBe(DEAD_INVITE);
    expect(await findMembershipByUser(db, organization.id, joinerId)).toBeUndefined();
  });

  it("refuses a revoked invite", async () => {
    const { invite, managerId, joinerId } = await setup();
    await revokeOrganizationInvite(managerId, invite.id);

    expect(await errorStatus(redeemOrganizationInvite(joinerId, invite.token))).toBe(404);
  });

  it("refuses an invite that has been used up", async () => {
    const { invite, joinerId } = await setup({ maxUses: 1 });
    await redeemOrganizationInvite(joinerId, invite.token);
    const lateId = await fixtures.user("Lee", "Park");

    expect(await errorMessage(redeemOrganizationInvite(lateId, invite.token))).toBe(DEAD_INVITE);
  });

  it("refuses to join a full organization, and doesn't use the invite", async () => {
    const { invite, joinerId } = await setup({ memberLimit: 1 });

    const redeem = redeemOrganizationInvite(joinerId, invite.token);

    expect(await errorStatus(redeem)).toBe(409);
    expect(await useCount(invite.id)).toBe(0);
  });

  it("lets only one person take the last seat", async () => {
    const { organization, invite, joinerId } = await setup({ memberLimit: 2 });
    const otherId = await fixtures.user("Lee", "Park");

    const results = await Promise.allSettled([
      redeemOrganizationInvite(joinerId, invite.token),
      redeemOrganizationInvite(otherId, invite.token),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(await useCount(invite.id)).toBe(1);
    const active = await db.query.organizationMembership.findMany({
      where: (m, { eq: equals }) => equals(m.organizationId, organization.id),
    });
    expect(active).toHaveLength(2);
  });

  it("lets only one person take an invite's last use", async () => {
    const { invite, joinerId } = await setup({ maxUses: 1 });
    const otherId = await fixtures.user("Lee", "Park");

    const results = await Promise.allSettled([
      redeemOrganizationInvite(joinerId, invite.token),
      redeemOrganizationInvite(otherId, invite.token),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(await useCount(invite.id)).toBe(1);
  });

  it("brings back someone who was removed, with the invite's role and their first joined date", async () => {
    const { organization, invite, managerId, joinerId } = await setup({ role: "Manager" });
    const old = await fixtures.member(organization.id, joinerId, "Viewer");
    await removeMember(managerId, old.id);

    const { membership, joined } = await joinOrganization(joinerId, invite.token);

    expect(joined).toBe(true);
    expect(membership).toMatchObject({ id: old.id, status: "active", roleName: "Manager" });
    const [row] = await db.query.organizationMembership.findMany({
      where: (m, { eq: equals }) => equals(m.id, old.id),
    });
    expect(row?.joinedAt?.getTime()).toBe(old.joinedAt?.getTime());
  });

  it("counts a seat for someone coming back", async () => {
    const { organization, invite, managerId, joinerId } = await setup({ memberLimit: 2 });
    const old = await fixtures.member(organization.id, joinerId, "Viewer");
    await removeMember(managerId, old.id);
    const otherId = await fixtures.user("Lee", "Park");
    await redeemOrganizationInvite(otherId, invite.token);

    expect(await errorStatus(redeemOrganizationInvite(joinerId, invite.token))).toBe(409);
  });

  it("gives someone invited their place without needing another seat", async () => {
    const { organization, invite, joinerId } = await setup({ memberLimit: 2 });
    await fixtures.member(organization.id, joinerId, "Viewer", "invited");

    const { membership, joined } = await joinOrganization(joinerId, invite.token);

    expect(joined).toBe(true);
    expect(membership?.status).toBe("active");
  });

  it("leaves the person's personal gardens alone", async () => {
    const { invite, joinerId } = await setup();
    const [personal] = await db
      .insert(garden)
      .values({ ownerUserId: joinerId, name: "Back yard", createdByUserId: joinerId })
      .returning();
    if (!personal) throw new Error("Failed to create test garden");
    fixtures.trackGarden(personal.id);

    await redeemOrganizationInvite(joinerId, invite.token);

    const [after] = await db.select().from(garden).where(eq(garden.id, personal.id));
    expect(after).toMatchObject({ ownerUserId: joinerId, organizationId: null });
  });

  it("gives access to the organization's gardens", async () => {
    const { organization, invite, managerId, joinerId } = await setup();
    const shared = await fixtures.organizationGarden(organization.id, managerId);
    expect(await errorStatus(getGarden(joinerId, shared.id))).toBe(404);

    await redeemOrganizationInvite(joinerId, invite.token);

    expect((await getGarden(joinerId, shared.id)).id).toBe(shared.id);
  });
});

describe("the limit on wrong codes", () => {
  it("stops an account after 10 wrong codes, across looking up and joining", async () => {
    const userId = await fixtures.user();

    for (let i = 0; i < 5; i++) {
      expect(await errorStatus(lookUpOrganizationInvite(userId, UNKNOWN_CODE))).toBe(404);
      expect(await errorStatus(redeemOrganizationInvite(userId, UNKNOWN_CODE))).toBe(404);
    }

    expect(await errorStatus(lookUpOrganizationInvite(userId, UNKNOWN_CODE))).toBe(429);
    expect(await errorStatus(redeemOrganizationInvite(userId, UNKNOWN_CODE))).toBe(429);
  });

  it("stops a working code too once the limit is reached", async () => {
    const { invite, joinerId } = await setup();
    for (let i = 0; i < 10; i++)
      await errorStatus(lookUpOrganizationInvite(joinerId, UNKNOWN_CODE));

    expect(await errorStatus(redeemOrganizationInvite(joinerId, invite.token))).toBe(429);
  });

  it("can't be beaten by sending guesses all at once", async () => {
    const userId = await fixtures.user();

    const statuses = await Promise.all(
      Array.from({ length: 15 }, () => errorStatus(lookUpOrganizationInvite(userId, UNKNOWN_CODE))),
    );

    expect(statuses.filter((status) => status === 404)).toHaveLength(10);
    expect(statuses.filter((status) => status === 429)).toHaveLength(5);
  });

  it("doesn't count a code that works", async () => {
    const { invite, joinerId } = await setup();

    await lookUpOrganizationInvite(joinerId, invite.token);
    await redeemOrganizationInvite(joinerId, invite.token);

    expect(await attemptsUsed(joinerId)).toBe(0);
  });

  it("doesn't count a full organization, because the code was right", async () => {
    const { invite, joinerId } = await setup({ memberLimit: 1 });

    await errorStatus(redeemOrganizationInvite(joinerId, invite.token));

    expect(await attemptsUsed(joinerId)).toBe(0);
  });

  it("counts a wrong code even though the failed join is rolled back", async () => {
    const userId = await fixtures.user();

    await errorStatus(redeemOrganizationInvite(userId, UNKNOWN_CODE));

    expect(await attemptsUsed(userId)).toBe(1);
  });

  it("starts again once the minute is over", async () => {
    const userId = await fixtures.user();
    for (let i = 0; i < 11; i++) await errorStatus(lookUpOrganizationInvite(userId, UNKNOWN_CODE));
    await db
      .update(rateLimitCounter)
      .set({ windowStartedAt: new Date(Date.now() - 61_000) })
      .where(eq(rateLimitCounter.userId, userId));

    expect(await errorStatus(lookUpOrganizationInvite(userId, UNKNOWN_CODE))).toBe(404);
    expect(await attemptsUsed(userId)).toBe(1);
  });

  it("keeps each account's count separate", async () => {
    const userId = await fixtures.user();
    const otherId = await fixtures.user();
    for (let i = 0; i < 11; i++) await errorStatus(lookUpOrganizationInvite(userId, UNKNOWN_CODE));

    expect(await errorStatus(lookUpOrganizationInvite(otherId, UNKNOWN_CODE))).toBe(404);
  });
});

describe("leaveOrganization", () => {
  it("ends the membership and frees the seat", async () => {
    const { organization, invite, joinerId } = await setup({ memberLimit: 2 });
    await redeemOrganizationInvite(joinerId, invite.token);

    await leaveOrganization(joinerId, organization.id);

    const after = await findMembershipByUser(db, organization.id, joinerId);
    expect(after?.status).toBe("removed");
    const otherId = await fixtures.user("Lee", "Park");
    expect((await redeemOrganizationInvite(otherId, invite.token)).joined).toBe(true);
  });

  it("takes away access to the organization's gardens", async () => {
    const { organization, invite, managerId, joinerId } = await setup();
    const shared = await fixtures.organizationGarden(organization.id, managerId);
    await redeemOrganizationInvite(joinerId, invite.token);
    expect((await listGardens(joinerId, { limit: 10 })).items).toHaveLength(1);

    await leaveOrganization(joinerId, organization.id);

    expect(await errorStatus(getGarden(joinerId, shared.id))).toBe(404);
    expect((await listGardens(joinerId, { limit: 10 })).items).toHaveLength(0);
  });

  it("deletes their garden overrides, so old access doesn't come back when they rejoin", async () => {
    const { organization, invite, managerId, joinerId } = await setup();
    const shared = await fixtures.organizationGarden(organization.id, managerId);
    const { membership } = await joinOrganization(joinerId, invite.token);
    if (!membership) throw new Error("Membership is missing");
    await setGardenPermission(db, organization.id, {
      organizationMembershipId: membership.id,
      gardenId: shared.id,
      resourceRoleId: await roleId("Contributor"),
    });

    await leaveOrganization(joinerId, organization.id);
    await redeemOrganizationInvite(joinerId, invite.token);

    expect((await getGarden(joinerId, shared.id)).capabilities).toEqual(["view"]);
  });

  it("refuses the owner, even when another manager stays", async () => {
    const { organization, invite, managerId, joinerId } = await setup({ role: "Manager" });
    await redeemOrganizationInvite(joinerId, invite.token);

    const leave = leaveOrganization(managerId, organization.id);

    expect(await errorStatus(leave)).toBe(409);
    const after = await findMembershipByUser(db, organization.id, managerId);
    expect(after?.status).toBe("active");
  });

  it("refuses an owner who is the only member", async () => {
    const { organization, managerId } = await setup();

    expect(await errorStatus(leaveOrganization(managerId, organization.id))).toBe(409);
  });

  it("lets a manager who isn't the owner leave", async () => {
    const { organization, invite, joinerId } = await setup({ role: "Manager" });
    await redeemOrganizationInvite(joinerId, invite.token);

    await leaveOrganization(joinerId, organization.id);

    const after = await findMembershipByUser(db, organization.id, joinerId);
    expect(after?.status).toBe("removed");
  });

  it("lets every manager but the owner leave, even all at once", async () => {
    const { organization, invite, managerId, joinerId } = await setup({ role: "Manager" });
    const otherId = await fixtures.user("Lee", "Park");
    await redeemOrganizationInvite(joinerId, invite.token);
    await redeemOrganizationInvite(otherId, invite.token);

    const results = await Promise.allSettled([
      leaveOrganization(joinerId, organization.id),
      leaveOrganization(otherId, organization.id),
      leaveOrganization(managerId, organization.id),
    ]);

    expect(results.map((result) => result.status)).toEqual(["fulfilled", "fulfilled", "rejected"]);
  });

  it("answers 404 to anyone who isn't an active member", async () => {
    const { organization, invite, joinerId } = await setup();
    expect(await errorStatus(leaveOrganization(joinerId, organization.id))).toBe(404);

    await redeemOrganizationInvite(joinerId, invite.token);
    await leaveOrganization(joinerId, organization.id);

    expect(await errorStatus(leaveOrganization(joinerId, organization.id))).toBe(404);
  });

  it("answers 404 for an organization that doesn't exist", async () => {
    const userId = await fixtures.user();

    const leave = leaveOrganization(userId, "7c9e6679-7425-40de-944b-e07fc1f90ae7");

    expect(await errorStatus(leave)).toBe(404);
  });

  it("lets a member who left come back", async () => {
    const { organization, invite, joinerId } = await setup();
    await redeemOrganizationInvite(joinerId, invite.token);
    await leaveOrganization(joinerId, organization.id);

    const { joined, membership } = await joinOrganization(joinerId, invite.token);

    expect(joined).toBe(true);
    expect(membership?.status).toBe("active");
  });

  it("keeps the status change to the organization being left", async () => {
    const first = await setup();
    const second = await setup();
    await redeemOrganizationInvite(first.joinerId, first.invite.token);
    await redeemOrganizationInvite(first.joinerId, second.invite.token);

    await leaveOrganization(first.joinerId, first.organization.id);

    const other = await findMembershipByUser(db, second.organization.id, first.joinerId);
    expect(other?.status).toBe("active");
  });
});
