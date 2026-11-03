import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { setGardenPermission } from "../../src/repositories/gardenPermissionRepository.js";
import { findBuiltInRole } from "../../src/repositories/resourceRoleRepository.js";
import { createGarden, getGarden, listGardens } from "../../src/services/gardenService.js";
import { errorMessage, errorStatus } from "./support/errors.js";
import { createFixtures } from "./support/fixtures.js";

const fixtures = createFixtures();
afterEach(() => fixtures.cleanup());

const MISSING_ID = "00000000-0000-4000-8000-000000000000";

// Expected sets are copied from the built-in roles table in docs/data-model.md.
const ALL_GARDEN_CAPABILITIES = [
  "add_harvest",
  "add_milestone",
  "add_observation",
  "create_bed",
  "create_planting",
  "edit_bed",
  "edit_garden",
  "edit_planting",
  "upload_photo",
  "view",
];
const CONTRIBUTOR = ["add_harvest", "add_milestone", "add_observation", "upload_photo", "view"];

async function roleId(name: string) {
  const role = await findBuiltInRole(db, name);
  if (!role) throw new Error(`Built-in role ${name} is missing`);
  return role.id;
}

async function personal(userId: string, name = "Back yard") {
  const created = await createGarden(userId, { name });
  fixtures.trackGarden(created.id);
  return created;
}

async function organizationSetup(organizationType: "standard" | "educational" = "educational") {
  const managerId = await fixtures.user("Maya", "Lopez");
  const { organization } = await fixtures.organizationWithManager(managerId, { organizationType });
  return { organization, managerId };
}

describe("createGarden", () => {
  it("creates a personal garden that its owner has full control of", async () => {
    const userId = await fixtures.user();

    const created = await personal(userId);

    expect(created).toMatchObject({
      name: "Back yard",
      description: null,
      ownerUserId: userId,
      organizationId: null,
      createdByUserId: userId,
    });
    expect([...created.capabilities].sort()).toEqual(ALL_GARDEN_CAPABILITIES);
  });

  it("keeps the description it is given", async () => {
    const userId = await fixtures.user();

    const created = await createGarden(userId, { name: "Herbs", description: "By the door" });
    fixtures.trackGarden(created.id);

    expect(created.description).toBe("By the door");
  });

  it("creates an organization garden for someone who manages the organization's members", async () => {
    const { organization, managerId } = await organizationSetup();

    const created = await createGarden(managerId, {
      name: "School garden",
      organizationId: organization.id,
    });
    fixtures.trackGarden(created.id);

    expect(created).toMatchObject({
      ownerUserId: null,
      organizationId: organization.id,
      createdByUserId: managerId,
    });
    expect([...created.capabilities].sort()).toEqual(ALL_GARDEN_CAPABILITIES);
  });

  it("refuses members who can't manage members, and tells outsiders the organization isn't there", async () => {
    const { organization } = await organizationSetup();
    const memberId = await fixtures.user("Sam", "Chen");
    await fixtures.member(organization.id, memberId, "Member");
    const outsiderId = await fixtures.user("Sue", "Stranger");
    const input = { name: "Nope", organizationId: organization.id };

    const asMember = await errorStatus(createGarden(memberId, input));
    const asOutsider = await errorStatus(createGarden(outsiderId, input));
    const unknown = await errorStatus(
      createGarden(outsiderId, { ...input, organizationId: MISSING_ID }),
    );

    expect([asMember, asOutsider, unknown]).toEqual([403, 404, 404]);
  });
});

describe("getGarden", () => {
  it("shows a personal garden to its owner only, even to managers of the organizations they share", async () => {
    const { organization, managerId } = await organizationSetup();
    const ownerId = await fixtures.user("Sam", "Chen");
    await fixtures.member(organization.id, ownerId, "Member");
    const garden = await personal(ownerId);

    const asOwner = await getGarden(ownerId, garden.id);
    const asManager = await errorStatus(getGarden(managerId, garden.id));

    expect(asOwner.id).toBe(garden.id);
    expect(asManager).toBe(404);
  });

  it("gives an organization member the capabilities of their role", async () => {
    const { organization, managerId } = await organizationSetup();
    const memberId = await fixtures.user("Sam", "Chen");
    await fixtures.member(organization.id, memberId, "Member");
    const garden = await fixtures.organizationGarden(organization.id, managerId);

    const asMember = await getGarden(memberId, garden.id);
    const asManager = await getGarden(managerId, garden.id);

    expect(asMember.capabilities).toEqual(["view"]);
    expect([...asManager.capabilities].sort()).toEqual(ALL_GARDEN_CAPABILITIES);
  });

  it("shows only the garden capabilities, not the organization ones a Manager also holds", async () => {
    const { organization, managerId } = await organizationSetup();
    const garden = await fixtures.organizationGarden(organization.id, managerId);

    const asManager = await getGarden(managerId, garden.id);

    expect(asManager.capabilities).not.toContain("manage_members");
  });

  it("uses a member's garden override instead of their role", async () => {
    const { organization, managerId } = await organizationSetup();
    const memberId = await fixtures.user("Sam", "Chen");
    const member = await fixtures.member(organization.id, memberId, "Member");
    const garden = await fixtures.organizationGarden(organization.id, managerId);
    await setGardenPermission(db, organization.id, {
      organizationMembershipId: member.id,
      gardenId: garden.id,
      resourceRoleId: await roleId("Contributor"),
    });

    const asMember = await getGarden(memberId, garden.id);

    expect([...asMember.capabilities].sort()).toEqual(CONTRIBUTOR);
  });

  it("lets an override lower a Manager's access on one garden", async () => {
    const { organization, managerId } = await organizationSetup();
    const secondManagerId = await fixtures.user("Priya", "Nair");
    const secondManager = await fixtures.member(organization.id, secondManagerId, "Manager");
    const garden = await fixtures.organizationGarden(organization.id, managerId);
    await setGardenPermission(db, organization.id, {
      organizationMembershipId: secondManager.id,
      gardenId: garden.id,
      resourceRoleId: await roleId("Viewer"),
    });

    const asSecondManager = await getGarden(secondManagerId, garden.id);

    expect(asSecondManager.capabilities).toEqual(["view"]);
  });

  it("hides the garden from anyone who can't view it, with the same answer as for one that doesn't exist", async () => {
    const { organization, managerId } = await organizationSetup();
    const studentId = await fixtures.user("Stu", "Dent");
    await fixtures.member(organization.id, studentId, "Student");
    const removedId = await fixtures.user("Rex", "Removed");
    await fixtures.member(organization.id, removedId, "Member", "removed");
    const invitedId = await fixtures.user("Ira", "Invited");
    await fixtures.member(organization.id, invitedId, "Member", "invited");
    const outsiderId = await fixtures.user("Sue", "Stranger");
    const garden = await fixtures.organizationGarden(organization.id, managerId);

    const statuses = await Promise.all(
      [studentId, removedId, invitedId, outsiderId].map((id) =>
        errorStatus(getGarden(id, garden.id)),
      ),
    );
    const hidden = await errorMessage(getGarden(outsiderId, garden.id));
    const missing = await errorMessage(getGarden(outsiderId, MISSING_ID));

    expect(statuses).toEqual([404, 404, 404, 404]);
    expect(hidden).toBe("Garden not found.");
    expect(hidden).toBe(missing);
  });
});

describe("listGardens", () => {
  it("lists the caller's personal gardens and the organization gardens they can view, and nothing else", async () => {
    const { organization, managerId } = await organizationSetup();
    const memberId = await fixtures.user("Sam", "Chen");
    await fixtures.member(organization.id, memberId, "Member");
    const own = await personal(memberId, "Mine");
    const shared = await fixtures.organizationGarden(organization.id, managerId);
    await personal(managerId, "Manager's own");
    const other = await organizationSetup();
    await fixtures.organizationGarden(other.organization.id, other.managerId);

    const listed = await listGardens(memberId, { limit: 10 });

    expect(listed.items.map((g) => g.id).sort()).toEqual([own.id, shared.id].sort());
  });

  it("leaves out organization gardens the caller's role can't view, and ones from removed memberships", async () => {
    const { organization, managerId } = await organizationSetup();
    const studentId = await fixtures.user("Stu", "Dent");
    await fixtures.member(organization.id, studentId, "Student");
    const removedId = await fixtures.user("Rex", "Removed");
    await fixtures.member(organization.id, removedId, "Member", "removed");
    await fixtures.organizationGarden(organization.id, managerId);

    expect((await listGardens(studentId, { limit: 10 })).items).toEqual([]);
    expect((await listGardens(removedId, { limit: 10 })).items).toEqual([]);
  });

  it("includes a garden a role can't view when the member has an override that can", async () => {
    const { organization, managerId } = await organizationSetup();
    const studentId = await fixtures.user("Stu", "Dent");
    const student = await fixtures.member(organization.id, studentId, "Student");
    const garden = await fixtures.organizationGarden(organization.id, managerId);
    await setGardenPermission(db, organization.id, {
      organizationMembershipId: student.id,
      gardenId: garden.id,
      resourceRoleId: await roleId("Viewer"),
    });

    const listed = await listGardens(studentId, { limit: 10 });

    expect(listed.items.map((g) => [g.id, g.capabilities])).toEqual([[garden.id, ["view"]]]);
  });

  it("shows each garden with what the caller may do on it", async () => {
    const { organization, managerId } = await organizationSetup();
    const memberId = await fixtures.user("Sam", "Chen");
    await fixtures.member(organization.id, memberId, "Member");
    const own = await personal(memberId, "Mine");
    const shared = await fixtures.organizationGarden(organization.id, managerId);

    const listed = await listGardens(memberId, { limit: 10 });

    const byId = Object.fromEntries(listed.items.map((g) => [g.id, [...g.capabilities].sort()]));
    expect(byId[own.id]).toEqual(ALL_GARDEN_CAPABILITIES);
    expect(byId[shared.id]).toEqual(["view"]);
  });

  it("pages through gardens, newest first, without repeating or skipping any", async () => {
    const userId = await fixtures.user();
    const first = await personal(userId, "First");
    const second = await personal(userId, "Second");
    const third = await personal(userId, "Third");

    const page1 = await listGardens(userId, { limit: 2 });
    const page2 = await listGardens(userId, { limit: 2, after: page1.next ?? undefined });

    expect(page1.items.map((g) => g.id)).toEqual([third.id, second.id]);
    expect(page1.next).not.toBeNull();
    expect(page2.items.map((g) => g.id)).toEqual([first.id]);
    expect(page2.next).toBeNull();
  });
});

describe("listGardens: one organization", () => {
  it("lists only that organization's gardens, never personal ones or another organization's", async () => {
    const { organization, managerId } = await organizationSetup();
    const memberId = await fixtures.user("Sam", "Chen");
    await fixtures.member(organization.id, memberId, "Member");
    const shared = await fixtures.organizationGarden(organization.id, managerId);
    await personal(memberId, "Mine");
    const other = await organizationSetup();
    await fixtures.member(other.organization.id, memberId, "Member");
    await fixtures.organizationGarden(other.organization.id, other.managerId);

    const listed = await listGardens(memberId, { limit: 10, organizationId: organization.id });

    expect(listed.items.map((g) => g.id)).toEqual([shared.id]);
    expect(listed.items[0]?.capabilities).toEqual(["view"]);
  });

  it("includes a garden the member reaches only through an override", async () => {
    const { organization, managerId } = await organizationSetup();
    const studentId = await fixtures.user("Stu", "Dent");
    const student = await fixtures.member(organization.id, studentId, "Student");
    const shared = await fixtures.organizationGarden(organization.id, managerId);
    await fixtures.organizationGarden(organization.id, managerId);
    await setGardenPermission(db, organization.id, {
      organizationMembershipId: student.id,
      gardenId: shared.id,
      resourceRoleId: await roleId("Contributor"),
    });

    const listed = await listGardens(studentId, { limit: 10, organizationId: organization.id });

    expect(listed.items.map((g) => g.id)).toEqual([shared.id]);
    expect([...(listed.items[0]?.capabilities ?? [])].sort()).toEqual(CONTRIBUTOR);
  });

  it("gives a member whose role can't view gardens an empty page", async () => {
    const { organization, managerId } = await organizationSetup();
    const studentId = await fixtures.user("Stu", "Dent");
    await fixtures.member(organization.id, studentId, "Student");
    await fixtures.organizationGarden(organization.id, managerId);

    const listed = await listGardens(studentId, { limit: 10, organizationId: organization.id });

    expect(listed).toEqual({ items: [], next: null });
  });

  it("tells non-members, removed and invited members, and everyone asking about a missing organization that it isn't there", async () => {
    const { organization, managerId } = await organizationSetup();
    await fixtures.organizationGarden(organization.id, managerId);
    const removedId = await fixtures.user("Rex", "Removed");
    await fixtures.member(organization.id, removedId, "Member", "removed");
    const invitedId = await fixtures.user("Ira", "Invited");
    await fixtures.member(organization.id, invitedId, "Member", "invited");
    const outsiderId = await fixtures.user("Sue", "Stranger");

    const statuses = await Promise.all(
      [removedId, invitedId, outsiderId].map((id) =>
        errorStatus(listGardens(id, { limit: 10, organizationId: organization.id })),
      ),
    );
    const hidden = await errorMessage(
      listGardens(outsiderId, { limit: 10, organizationId: organization.id }),
    );
    const missing = await errorMessage(
      listGardens(outsiderId, { limit: 10, organizationId: MISSING_ID }),
    );

    expect(statuses).toEqual([404, 404, 404]);
    expect(hidden).toBe("Organization not found.");
    expect(missing).toBe(hidden);
  });

  it("pages through one organization's gardens, newest first", async () => {
    const { organization, managerId } = await organizationSetup();
    const first = await fixtures.organizationGarden(organization.id, managerId);
    const second = await fixtures.organizationGarden(organization.id, managerId);
    const third = await fixtures.organizationGarden(organization.id, managerId);
    await personal(managerId, "Manager's own");

    const page1 = await listGardens(managerId, { limit: 2, organizationId: organization.id });
    const page2 = await listGardens(managerId, {
      limit: 2,
      after: page1.next ?? undefined,
      organizationId: organization.id,
    });

    expect(page1.items.map((g) => g.id)).toEqual([third.id, second.id]);
    expect(page1.next).not.toBeNull();
    expect(page2.items.map((g) => g.id)).toEqual([first.id]);
    expect(page2.next).toBeNull();
  });
});
