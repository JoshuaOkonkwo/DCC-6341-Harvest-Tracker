import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import {
  countActiveMembersWithCapability,
  countMembershipsTowardLimit,
  findMembershipById,
  findMembershipByUser,
  listMembers,
  lockOrganization,
  updateMembershipRole,
  updateMembershipStatus,
} from "../../src/repositories/organizationMemberRepository.js";
import { findBuiltInRole } from "../../src/repositories/resourceRoleRepository.js";
import { createFixtures } from "./support/fixtures.js";

const fixtures = createFixtures();
afterEach(() => fixtures.cleanup());

describe("listMembers", () => {
  it("lists an organization's members with their names and roles", async () => {
    const managerId = await fixtures.user("Maya", "Lopez");
    const { organization } = await fixtures.organizationWithManager(managerId);
    const memberId = await fixtures.user("Sam", "Chen");
    await fixtures.member(organization.id, memberId, "Viewer");

    const { items } = await listMembers(db, organization.id, { limit: 10 });

    expect(
      items.map((m) => [m.userId, m.firstName, m.lastName, m.roleName, m.status]).sort(),
    ).toEqual(
      [
        [managerId, "Maya", "Lopez", "Manager", "active"],
        [memberId, "Sam", "Chen", "Viewer", "active"],
      ].sort(),
    );
  });

  it("leaves out removed members", async () => {
    const managerId = await fixtures.user();
    const { organization } = await fixtures.organizationWithManager(managerId);
    const removedId = await fixtures.user("Sam", "Chen");
    await fixtures.member(organization.id, removedId, "Viewer", "removed");

    const { items } = await listMembers(db, organization.id, { limit: 10 });

    expect(items.map((m) => m.userId)).toEqual([managerId]);
  });

  it("lists only removed members when asked to", async () => {
    const managerId = await fixtures.user();
    const { organization } = await fixtures.organizationWithManager(managerId);
    const removedId = await fixtures.user("Sam", "Chen");
    await fixtures.member(organization.id, removedId, "Viewer", "removed");
    await fixtures.member(organization.id, await fixtures.user("Priya", "Nair"), "Viewer");

    const { items } = await listMembers(db, organization.id, { limit: 10, status: "removed" });

    expect(items.map((m) => [m.userId, m.status])).toEqual([[removedId, "removed"]]);
  });

  it("pages through members without repeating or skipping any", async () => {
    const managerId = await fixtures.user();
    const { organization } = await fixtures.organizationWithManager(managerId);
    const secondId = await fixtures.user("Sam", "Chen");
    const thirdId = await fixtures.user("Priya", "Nair");
    await fixtures.member(organization.id, secondId);
    await fixtures.member(organization.id, thirdId);

    const firstPage = await listMembers(db, organization.id, { limit: 2 });
    const secondPage = await listMembers(db, organization.id, {
      limit: 2,
      after: firstPage.next ?? undefined,
    });

    expect(firstPage.items.map((m) => m.userId)).toEqual([managerId, secondId]);
    expect(firstPage.next).not.toBeNull();
    expect(secondPage.items.map((m) => m.userId)).toEqual([thirdId]);
    expect(secondPage.next).toBeNull();
  });
});

describe("finding a membership", () => {
  it("finds a user's membership in an organization, with its role and status", async () => {
    const managerId = await fixtures.user();
    const { organization } = await fixtures.organizationWithManager(managerId);
    const invitedId = await fixtures.user("Sam", "Chen");
    await fixtures.member(organization.id, invitedId, "Contributor", "invited");
    const strangerId = await fixtures.user("Priya", "Nair");

    const manager = await findMembershipByUser(db, organization.id, managerId);
    const invited = await findMembershipByUser(db, organization.id, invitedId);
    const stranger = await findMembershipByUser(db, organization.id, strangerId);

    expect([manager?.roleName, manager?.status]).toEqual(["Manager", "active"]);
    expect([invited?.roleName, invited?.status]).toEqual(["Contributor", "invited"]);
    expect(stranger).toBeUndefined();
  });

  it("finds a membership by id only within its own organization", async () => {
    const managerId = await fixtures.user();
    const { organization, managerMembership } = await fixtures.organizationWithManager(managerId);
    const otherManagerId = await fixtures.user("Sam", "Chen");
    const { organization: otherOrganization } =
      await fixtures.organizationWithManager(otherManagerId);

    const inOwnOrganization = await findMembershipById(db, organization.id, managerMembership.id);
    const inOtherOrganization = await findMembershipById(
      db,
      otherOrganization.id,
      managerMembership.id,
    );

    expect(inOwnOrganization?.userId).toBe(managerId);
    expect(inOtherOrganization).toBeUndefined();
  });
});

describe("updating a membership", () => {
  it("changes a member's role", async () => {
    const managerId = await fixtures.user();
    const { organization } = await fixtures.organizationWithManager(managerId);
    const memberId = await fixtures.user("Sam", "Chen");
    const membership = await fixtures.member(organization.id, memberId, "Viewer");
    const manager = await findBuiltInRole(db, "Manager");

    const updated = await updateMembershipRole(db, organization.id, membership.id, manager!.id);

    expect(updated?.roleName).toBe("Manager");
    expect((await findMembershipById(db, organization.id, membership.id))?.roleName).toBe(
      "Manager",
    );
  });

  it("does not change a membership in another organization", async () => {
    const managerId = await fixtures.user();
    const { organization } = await fixtures.organizationWithManager(managerId);
    const otherManagerId = await fixtures.user("Sam", "Chen");
    const { managerMembership: otherMembership } =
      await fixtures.organizationWithManager(otherManagerId);
    const member = await findBuiltInRole(db, "Viewer");

    const updated = await updateMembershipRole(db, organization.id, otherMembership.id, member!.id);

    expect(updated).toBeUndefined();
    expect(
      (await findMembershipByUser(db, otherMembership.organizationId, otherManagerId))?.roleName,
    ).toBe("Manager");
  });

  it("changes a member's status and records when they first became active", async () => {
    const managerId = await fixtures.user();
    const { organization } = await fixtures.organizationWithManager(managerId);
    const memberId = await fixtures.user("Sam", "Chen");
    const membership = await fixtures.member(organization.id, memberId, "Viewer", "invited");
    expect(membership.joinedAt).toBeNull();

    const activated = await updateMembershipStatus(db, organization.id, membership.id, "active");
    const removed = await updateMembershipStatus(db, organization.id, membership.id, "removed");

    expect(activated?.status).toBe("active");
    expect(activated?.joinedAt).toBeInstanceOf(Date);
    expect(removed?.status).toBe("removed");
    expect(removed?.joinedAt).toEqual(activated?.joinedAt);
  });
});

describe("lockOrganization", () => {
  it("returns the settings the membership rules depend on", async () => {
    const managerId = await fixtures.user();
    const { organization } = await fixtures.organizationWithManager(managerId, {
      organizationType: "educational",
      memberLimit: 5,
    });

    const locked = await db.transaction((tx) => lockOrganization(tx, organization.id));

    expect(locked).toEqual({
      id: organization.id,
      organizationType: "educational",
      memberLimit: 5,
      ownerUserId: managerId,
    });
  });

  it("makes a second transaction wait until the first one finishes", async () => {
    const managerId = await fixtures.user();
    const { organization } = await fixtures.organizationWithManager(managerId);
    let releaseFirst!: () => void;
    let firstHasLock!: () => void;
    const firstMayFinish = new Promise<void>((resolve) => (releaseFirst = resolve));
    const firstLocked = new Promise<void>((resolve) => (firstHasLock = resolve));
    let secondGotLock = false;

    const first = db.transaction(async (tx) => {
      await lockOrganization(tx, organization.id);
      firstHasLock();
      await firstMayFinish;
    });
    await firstLocked;
    const second = db.transaction(async (tx) => {
      await lockOrganization(tx, organization.id);
      secondGotLock = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    const gotLockWhileFirstHeldIt = secondGotLock;
    releaseFirst();
    await Promise.all([first, second]);

    expect(gotLockWhileFirstHeldIt).toBe(false);
    expect(secondGotLock).toBe(true);
  });
});

describe("membership counts", () => {
  it("counts only active members whose role has the capability, and can leave one member out", async () => {
    const managerId = await fixtures.user();
    const { organization, managerMembership } = await fixtures.organizationWithManager(managerId);
    await fixtures.member(organization.id, await fixtures.user("A", "One"), "Viewer");
    await fixtures.member(organization.id, await fixtures.user("B", "Two"), "Manager", "invited");
    await fixtures.member(organization.id, await fixtures.user("C", "Three"), "Manager", "removed");
    const secondManager = await fixtures.member(
      organization.id,
      await fixtures.user("D", "Four"),
      "Manager",
    );

    const all = await countActiveMembersWithCapability(db, organization.id, "manage_members");
    const withoutSecond = await countActiveMembersWithCapability(
      db,
      organization.id,
      "manage_members",
      { excluding: secondManager.id },
    );
    const withoutFirst = await countActiveMembersWithCapability(
      db,
      organization.id,
      "manage_members",
      { excluding: managerMembership.id },
    );

    expect([all, withoutSecond, withoutFirst]).toEqual([2, 1, 1]);
  });

  it("counts invited and active memberships toward the member limit, but not removed ones", async () => {
    const managerId = await fixtures.user();
    const { organization } = await fixtures.organizationWithManager(managerId, { memberLimit: 10 });
    await fixtures.member(organization.id, await fixtures.user("A", "One"), "Viewer", "invited");
    await fixtures.member(organization.id, await fixtures.user("B", "Two"), "Viewer", "removed");
    await fixtures.member(organization.id, await fixtures.user("C", "Three"), "Viewer");

    expect(await countMembershipsTowardLimit(db, organization.id)).toBe(3);
  });
});
