import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { findBuiltInRole } from "../../src/repositories/resourceRoleRepository.js";
import {
  listGardenPermissions,
  setGardenPermission,
} from "../../src/repositories/gardenPermissionRepository.js";
import {
  changeMemberRole,
  listOrganizationMembers,
  reinstateMember,
  removeMember,
} from "../../src/services/organizationMemberService.js";
import { decodeCursor, encodeCursor } from "../../src/lib/pagination.js";
import { inTransaction } from "../../src/repositories/executor.js";
import {
  lockOrganization,
  updateMembershipRole,
} from "../../src/repositories/organizationMemberRepository.js";
import { errorMessage, errorStatus } from "./support/errors.js";
import { createFixtures } from "./support/fixtures.js";

const fixtures = createFixtures();
afterEach(() => fixtures.cleanup());

async function organizationWithPeople() {
  const managerId = await fixtures.user("Maya", "Lopez");
  const { organization, managerMembership } = await fixtures.organizationWithManager(managerId, {
    organizationType: "educational",
  });
  const people = {
    educator: await fixtures.user("Edna", "Park"),
    member: await fixtures.user("Sam", "Chen"),
    invited: await fixtures.user("Ira", "Invited"),
    removed: await fixtures.user("Rex", "Removed"),
    stranger: await fixtures.user("Sue", "Stranger"),
  };
  await fixtures.member(organization.id, people.educator, "Educator");
  await fixtures.member(organization.id, people.member, "Member");
  await fixtures.member(organization.id, people.invited, "Member", "invited");
  await fixtures.member(organization.id, people.removed, "Member", "removed");
  return { organization, managerId, managerMembership, ...people };
}

describe("listOrganizationMembers", () => {
  it("lets anyone with manage_members see everyone but removed members", async () => {
    const { organization, managerId, educator, member, invited } = await organizationWithPeople();

    const asManager = await listOrganizationMembers(managerId, organization.id, { limit: 10 });
    const asEducator = await listOrganizationMembers(educator, organization.id, { limit: 10 });

    const expected = [managerId, educator, member, invited].sort();
    expect(asManager.items.map((m) => m.userId).sort()).toEqual(expected);
    expect(asEducator.items.map((m) => m.userId).sort()).toEqual(expected);
  });

  it("refuses an active member without manage_members", async () => {
    const { organization, member } = await organizationWithPeople();

    expect(await errorStatus(listOrganizationMembers(member, organization.id, { limit: 10 }))).toBe(
      403,
    );
  });

  it.each(["invited", "removed", "stranger"] as const)(
    "tells a %s user the organization doesn't exist",
    async (who) => {
      const people = await organizationWithPeople();

      expect(
        await errorStatus(
          listOrganizationMembers(people[who], people.organization.id, { limit: 10 }),
        ),
      ).toBe(404);
    },
  );

  it("says 404 for an organization that doesn't exist", async () => {
    const { managerId } = await organizationWithPeople();

    expect(
      await errorStatus(
        listOrganizationMembers(managerId, "00000000-0000-4000-8000-000000000000", { limit: 10 }),
      ),
    ).toBe(404);
  });
});

async function roleId(name: string) {
  const role = await findBuiltInRole(db, name);
  if (!role) throw new Error(`Built-in role ${name} is missing`);
  return role.id;
}

async function simpleOrganization(organizationType: "standard" | "educational" = "standard") {
  const managerId = await fixtures.user("Maya", "Lopez");
  const { organization, managerMembership } = await fixtures.organizationWithManager(managerId, {
    organizationType,
  });
  const memberUserId = await fixtures.user("Sam", "Chen");
  const memberMembership = await fixtures.member(organization.id, memberUserId, "Member");
  return { organization, managerId, managerMembership, memberUserId, memberMembership };
}

describe("changeMemberRole", () => {
  it("lets a manager change a member's role", async () => {
    const { managerId, memberMembership } = await simpleOrganization();

    const updated = await changeMemberRole(managerId, memberMembership.id, await roleId("Manager"));

    expect(updated.roleName).toBe("Manager");
    expect(updated.id).toBe(memberMembership.id);
  });

  it("refuses roles that aren't available to this kind of organization", async () => {
    const standard = await simpleOrganization("standard");
    const educational = await simpleOrganization("educational");

    const educatorInStandard = await errorStatus(
      changeMemberRole(standard.managerId, standard.memberMembership.id, await roleId("Educator")),
    );
    const educatorInEducational = await changeMemberRole(
      educational.managerId,
      educational.memberMembership.id,
      await roleId("Educator"),
    );

    expect(educatorInStandard).toBe(400);
    expect(educatorInEducational.roleName).toBe("Educator");
  });

  it("refuses roles that can't be a membership's role, or don't exist", async () => {
    const { managerId, memberMembership } = await simpleOrganization();

    const preset = await errorStatus(
      changeMemberRole(managerId, memberMembership.id, await roleId("Viewer")),
    );
    const unknown = await errorStatus(
      changeMemberRole(managerId, memberMembership.id, "00000000-0000-4000-8000-000000000000"),
    );

    expect([preset, unknown]).toEqual([400, 400]);
  });

  it("won't take manage_members away from the last manager, but will once there are two", async () => {
    const { organization, managerId, managerMembership } = await simpleOrganization();
    const member = await roleId("Member");

    const alone = await errorStatus(changeMemberRole(managerId, managerMembership.id, member));
    const secondManager = await fixtures.member(
      organization.id,
      await fixtures.user("Priya", "Nair"),
      "Manager",
    );
    const withAnother = await changeMemberRole(managerId, managerMembership.id, member);

    expect(alone).toBe(409);
    expect(withAnother.roleName).toBe("Member");
    expect(secondManager.id).toBeDefined();
  });

  it("lets the last manager become an Educator, who can still manage members", async () => {
    const { managerId, managerMembership } = await simpleOrganization("educational");

    const updated = await changeMemberRole(
      managerId,
      managerMembership.id,
      await roleId("Educator"),
    );

    expect(updated.roleName).toBe("Educator");
  });

  it("refuses callers who can't manage members, and callers outside the organization", async () => {
    const { memberUserId, managerMembership, memberMembership } = await simpleOrganization();
    const other = await simpleOrganization();

    const asMember = await errorStatus(
      changeMemberRole(memberUserId, managerMembership.id, await roleId("Member")),
    );
    const fromOtherOrganization = await errorStatus(
      changeMemberRole(other.managerId, memberMembership.id, await roleId("Manager")),
    );

    expect(asMember).toBe(403);
    expect(fromOtherOrganization).toBe(404);
  });

  it("says 404 for a membership that doesn't exist", async () => {
    const { managerId } = await simpleOrganization();

    expect(
      await errorStatus(
        changeMemberRole(
          managerId,
          "00000000-0000-4000-8000-000000000000",
          await roleId("Manager"),
        ),
      ),
    ).toBe(404);
  });

  it("refuses to change a removed member", async () => {
    const { organization, managerId } = await simpleOrganization();
    const removed = await fixtures.member(
      organization.id,
      await fixtures.user("Rex", "Removed"),
      "Member",
      "removed",
    );

    expect(
      await errorStatus(changeMemberRole(managerId, removed.id, await roleId("Manager"))),
    ).toBe(409);
  });
});

describe("removeMember", () => {
  it("removes a member, hides them from the list, and drops their garden overrides", async () => {
    const { organization, managerId, memberMembership, memberUserId } = await simpleOrganization();
    const orgGarden = await fixtures.organizationGarden(organization.id, managerId);
    await setGardenPermission(db, organization.id, {
      organizationMembershipId: memberMembership.id,
      gardenId: orgGarden.id,
      resourceRoleId: await roleId("Contributor"),
    });

    const removed = await removeMember(managerId, memberMembership.id);
    const listed = await listOrganizationMembers(managerId, organization.id, { limit: 10 });

    expect(removed.status).toBe("removed");
    expect(listed.items.map((m) => m.userId)).not.toContain(memberUserId);
    expect(await listGardenPermissions(db, organization.id, orgGarden.id)).toEqual([]);
  });

  it("won't remove the last manager, even if it's the manager removing themselves", async () => {
    const { managerId, managerMembership } = await simpleOrganization();

    expect(await errorStatus(removeMember(managerId, managerMembership.id))).toBe(409);
  });

  it("lets a manager leave when another manager remains", async () => {
    const { organization, managerId, managerMembership } = await simpleOrganization();
    await fixtures.member(organization.id, await fixtures.user("Priya", "Nair"), "Manager");

    const removed = await removeMember(managerId, managerMembership.id);

    expect(removed.status).toBe("removed");
  });

  it("refuses callers who can't manage members, outsiders, and members already removed", async () => {
    const { organization, managerId, memberUserId, managerMembership, memberMembership } =
      await simpleOrganization();
    const other = await simpleOrganization();
    const alreadyRemoved = await fixtures.member(
      organization.id,
      await fixtures.user("Rex", "Removed"),
      "Member",
      "removed",
    );

    const asMember = await errorStatus(removeMember(memberUserId, managerMembership.id));
    const fromOtherOrganization = await errorStatus(
      removeMember(other.managerId, memberMembership.id),
    );
    const twice = await errorStatus(removeMember(managerId, alreadyRemoved.id));

    expect([asMember, fromOtherOrganization, twice]).toEqual([403, 404, 409]);
  });
});

describe("finding removed members", () => {
  it("lets a manager list removed members so one can be reinstated", async () => {
    const { organization, managerId, memberMembership } = await simpleOrganization();
    await removeMember(managerId, memberMembership.id);

    const removed = await listOrganizationMembers(managerId, organization.id, {
      limit: 10,
      status: "removed",
    });
    const reinstated = await reinstateMember(managerId, removed.items[0]?.membershipId ?? "");

    expect(removed.items.map((m) => m.membershipId)).toEqual([memberMembership.id]);
    expect(reinstated.status).toBe("active");
  });

  it("still refuses members who can't manage members", async () => {
    const { organization, memberUserId } = await simpleOrganization();

    expect(
      await errorStatus(
        listOrganizationMembers(memberUserId, organization.id, { limit: 10, status: "removed" }),
      ),
    ).toBe(403);
  });
});

describe("reinstateMember", () => {
  it("brings a removed member back as an active member, keeping when they first joined", async () => {
    const { organization, managerId, memberMembership } = await simpleOrganization();
    const joinedAt = memberMembership.joinedAt;
    await removeMember(managerId, memberMembership.id);

    const reinstated = await reinstateMember(managerId, memberMembership.id);
    const listed = await listOrganizationMembers(managerId, organization.id, { limit: 10 });

    expect(reinstated.status).toBe("active");
    expect(listed.items.find((m) => m.membershipId === memberMembership.id)?.joinedAt).toEqual(
      joinedAt,
    );
  });

  it("only applies to removed members", async () => {
    const { managerId, memberMembership } = await simpleOrganization();

    expect(await errorStatus(reinstateMember(managerId, memberMembership.id))).toBe(409);
  });

  it("stops at the member limit, counting invited people too", async () => {
    const managerId = await fixtures.user();
    const { organization } = await fixtures.organizationWithManager(managerId, { memberLimit: 2 });
    const removed = await fixtures.member(
      organization.id,
      await fixtures.user("Rex", "Removed"),
      "Member",
      "removed",
    );
    const invited = await fixtures.member(
      organization.id,
      await fixtures.user("Ira", "Invited"),
      "Member",
      "invited",
    );

    const full = await errorStatus(reinstateMember(managerId, removed.id));
    await removeMember(managerId, invited.id);
    const withRoom = await reinstateMember(managerId, removed.id);

    expect(full).toBe(409);
    expect(withRoom.status).toBe("active");
  });

  it("refuses callers who can't manage members", async () => {
    const { organization, memberUserId } = await simpleOrganization();
    const removed = await fixtures.member(
      organization.id,
      await fixtures.user("Rex", "Removed"),
      "Member",
      "removed",
    );

    expect(await errorStatus(reinstateMember(memberUserId, removed.id))).toBe(403);
  });
});

describe("what an outsider can learn", () => {
  it("is the same whether a membership id exists in another organization or not at all", async () => {
    const { memberMembership } = await simpleOrganization();
    const outsider = await simpleOrganization();
    const manager = await roleId("Manager");

    const existsElsewhere = await errorMessage(
      changeMemberRole(outsider.managerId, memberMembership.id, manager),
    );
    const doesNotExist = await errorMessage(
      changeMemberRole(outsider.managerId, "00000000-0000-4000-8000-000000000000", manager),
    );

    expect(existsElsewhere).toBeDefined();
    expect(existsElsewhere).toBe(doesNotExist);
  });
});

describe("what the changes return", () => {
  it("is the same membership shape for a role change, a removal, and a reinstatement", async () => {
    const { managerId, memberMembership, memberUserId } = await simpleOrganization();
    const shape = {
      id: memberMembership.id,
      userId: memberUserId,
      organizationId: memberMembership.organizationId,
    };

    const changed = await changeMemberRole(managerId, memberMembership.id, await roleId("Manager"));
    const removed = await removeMember(managerId, memberMembership.id);
    const reinstated = await reinstateMember(managerId, memberMembership.id);

    for (const result of [changed, removed, reinstated]) {
      expect(result).toMatchObject(shape);
      expect(result.roleName).toBe("Manager");
    }
    expect([removed.status, reinstated.status]).toEqual(["removed", "active"]);
    expect(Object.keys(removed).sort()).toEqual(Object.keys(changed).sort());
  });
});

describe("paging with a real cursor", () => {
  it("carries on from where the last page ended", async () => {
    const { organization, managerId, memberUserId } = await simpleOrganization();
    const thirdId = await fixtures.user("Priya", "Nair");
    await fixtures.member(organization.id, thirdId);

    const first = await listOrganizationMembers(managerId, organization.id, { limit: 2 });
    const second = await listOrganizationMembers(managerId, organization.id, {
      limit: 2,
      after: decodeCursor(encodeCursor(first.next ?? { createdAt: "", id: "" })),
    });

    expect(first.items.map((m) => m.userId)).toEqual([managerId, memberUserId]);
    expect(second.items.map((m) => m.userId)).toEqual([thirdId]);
    expect(second.next).toBeNull();
  });
});

describe("a caller who loses the capability while waiting", () => {
  it("is refused instead of making the change", async () => {
    const { organization, managerId, memberMembership } = await simpleOrganization();
    const secondManagerId = await fixtures.user("Priya", "Nair");
    const secondManager = await fixtures.member(organization.id, secondManagerId, "Manager");
    const member = await roleId("Member");
    let releaseHolder!: () => void;
    let holderHasLock!: () => void;
    const holderMayFinish = new Promise<void>((resolve) => (releaseHolder = resolve));
    const holderLocked = new Promise<void>((resolve) => (holderHasLock = resolve));

    // Someone else holds the organization lock and, before letting go, demotes the second manager.
    const holder = inTransaction(async (tx) => {
      await lockOrganization(tx, organization.id);
      holderHasLock();
      await holderMayFinish;
      await updateMembershipRole(tx, organization.id, secondManager.id, member);
    });
    await holderLocked;
    const waiting = errorStatus(
      changeMemberRole(secondManagerId, memberMembership.id, await roleId("Manager")),
    );
    await new Promise((resolve) => setTimeout(resolve, 300));
    releaseHolder();
    await holder;

    expect(await waiting).toBe(403);
    expect(managerId).toBeDefined();
  });
});
