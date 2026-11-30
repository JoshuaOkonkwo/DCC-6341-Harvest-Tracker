import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import {
  capability,
  gardenBed,
  organizationMembership,
  planting,
  resourceRole,
  roleCapability,
} from "../../src/db/schema/index.js";
import { setGardenPermission } from "../../src/repositories/gardenPermissionRepository.js";
import { findBuiltInRole } from "../../src/repositories/resourceRoleRepository.js";
import {
  createGarden,
  deleteGarden,
  getGarden,
  listGardens,
  updateGarden,
} from "../../src/services/gardenService.js";
import { errorMessage, errorStatus } from "./support/errors.js";
import { addBed, nextCell } from "./support/beds.js";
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
const CONTRIBUTOR = [
  "add_harvest",
  "add_milestone",
  "add_observation",
  "create_bed",
  "create_planting",
  "edit_bed",
  "edit_planting",
  "upload_photo",
  "view",
];
// What the organization's owner holds on its gardens: everything, and managing who can access them.
const OWNER_ON_GARDEN = [...ALL_GARDEN_CAPABILITIES, "manage_permissions"].sort();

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

async function organizationSetup(organizationType: "standard" | "educational" = "standard") {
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

  it("creates an organization garden for someone whose role can create gardens", async () => {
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
    expect([...created.capabilities].sort()).toEqual(OWNER_ON_GARDEN);
  });

  it("refuses members who can't manage members, and tells outsiders the organization isn't there", async () => {
    const { organization } = await organizationSetup();
    const memberId = await fixtures.user("Sam", "Chen");
    await fixtures.member(organization.id, memberId, "Viewer");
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

describe("who can edit a garden", () => {
  async function canEdit(userId: string, gardenId: string) {
    return (await getGarden(userId, gardenId)).capabilities.includes("edit_garden");
  }

  it("is the owner alone for a personal garden, whatever they manage elsewhere", async () => {
    const { organization, managerId } = await organizationSetup();
    const ownerId = await fixtures.user("Sam", "Chen");
    await fixtures.member(organization.id, ownerId, "Viewer");
    const garden = await personal(ownerId);

    expect(garden.capabilities).toContain("edit_garden");
    expect(await canEdit(ownerId, garden.id)).toBe(true);
    expect(await errorStatus(getGarden(managerId, garden.id))).toBe(404);
  });

  it("includes the owner and Managers, whose role has edit_garden", async () => {
    const { organization, managerId } = await organizationSetup();
    const secondManagerId = await fixtures.user("Priya", "Nair");
    await fixtures.member(organization.id, secondManagerId, "Manager");
    const garden = await fixtures.organizationGarden(organization.id, managerId);

    expect(await canEdit(managerId, garden.id)).toBe(true);
    expect(await canEdit(secondManagerId, garden.id)).toBe(true);
  });

  it("leaves out Viewers and Contributors", async () => {
    const { organization, managerId } = await organizationSetup();
    const viewerId = await fixtures.user("Sam", "Chen");
    await fixtures.member(organization.id, viewerId, "Viewer");
    const contributorId = await fixtures.user("Lee", "Park");
    await fixtures.member(organization.id, contributorId, "Contributor");
    const garden = await fixtures.organizationGarden(organization.id, managerId);

    expect(await canEdit(viewerId, garden.id)).toBe(false);
    expect(await canEdit(contributorId, garden.id)).toBe(false);
  });

  it("follows the garden override, like every other capability", async () => {
    const { organization, managerId } = await organizationSetup();
    const secondManagerId = await fixtures.user("Priya", "Nair");
    const secondManager = await fixtures.member(organization.id, secondManagerId, "Manager");
    const viewerId = await fixtures.user("Sam", "Chen");
    const viewer = await fixtures.member(organization.id, viewerId, "Viewer");
    const garden = await fixtures.organizationGarden(organization.id, managerId);
    await setGardenPermission(db, organization.id, {
      organizationMembershipId: secondManager.id,
      gardenId: garden.id,
      resourceRoleId: await roleId("Viewer"),
    });
    await setGardenPermission(db, organization.id, {
      organizationMembershipId: viewer.id,
      gardenId: garden.id,
      resourceRoleId: await roleId("Manager"),
    });

    expect(await canEdit(secondManagerId, garden.id)).toBe(false);
    expect(await canEdit(viewerId, garden.id)).toBe(true);
  });

  it("always includes the organization's owner, whatever override they have", async () => {
    const { organization, managerId } = await organizationSetup();
    const garden = await fixtures.organizationGarden(organization.id, managerId);
    const [ownerMembership] = await db.query.organizationMembership.findMany({
      where: (m, { and: both, eq: equals }) =>
        both(equals(m.organizationId, organization.id), equals(m.userId, managerId)),
    });
    if (!ownerMembership) throw new Error("Owner membership is missing");
    await setGardenPermission(db, organization.id, {
      organizationMembershipId: ownerMembership.id,
      gardenId: garden.id,
      resourceRoleId: await roleId("Viewer"),
    });

    expect(await canEdit(managerId, garden.id)).toBe(true);
  });
});

describe("getGarden", () => {
  it("shows a personal garden to its owner only, even to managers of the organizations they share", async () => {
    const { organization, managerId } = await organizationSetup();
    const ownerId = await fixtures.user("Sam", "Chen");
    await fixtures.member(organization.id, ownerId, "Viewer");
    const garden = await personal(ownerId);

    const asOwner = await getGarden(ownerId, garden.id);
    const asManager = await errorStatus(getGarden(managerId, garden.id));

    expect(asOwner.id).toBe(garden.id);
    expect(asManager).toBe(404);
  });

  it("gives an organization member the capabilities of their role", async () => {
    const { organization, managerId } = await organizationSetup();
    const memberId = await fixtures.user("Sam", "Chen");
    await fixtures.member(organization.id, memberId, "Viewer");
    const garden = await fixtures.organizationGarden(organization.id, managerId);

    const asMember = await getGarden(memberId, garden.id);
    const asManager = await getGarden(managerId, garden.id);

    expect(asMember.capabilities).toEqual(["view"]);
    expect([...asManager.capabilities].sort()).toEqual(OWNER_ON_GARDEN);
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
    const member = await fixtures.member(organization.id, memberId, "Viewer");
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

    // Managing who can access the garden comes from their organization role, not the override.
    expect(asSecondManager.capabilities).toEqual(["view", "manage_permissions"]);
  });

  it("hides the garden from anyone who can't view it, with the same answer as for one that doesn't exist", async () => {
    const { organization, managerId } = await organizationSetup();
    const noAccessId = await fixtures.user("Stu", "Dent");
    await fixtures.member(organization.id, noAccessId, "Contributor");
    const removedId = await fixtures.user("Rex", "Removed");
    await fixtures.member(organization.id, removedId, "Viewer", "removed");
    const invitedId = await fixtures.user("Ira", "Invited");
    await fixtures.member(organization.id, invitedId, "Viewer", "invited");
    const outsiderId = await fixtures.user("Sue", "Stranger");
    const garden = await fixtures.organizationGarden(organization.id, managerId);
    await fixtures.hideGardenFromRole(garden.id, "Contributor");

    const statuses = await Promise.all(
      [noAccessId, removedId, invitedId, outsiderId].map((id) =>
        errorStatus(getGarden(id, garden.id)),
      ),
    );
    const hidden = await errorMessage(getGarden(outsiderId, garden.id));
    const missing = await errorMessage(getGarden(outsiderId, MISSING_ID));

    expect(statuses).toEqual([404, 404, 404, 404]);
    expect(hidden).toBe("Garden not found.");
    expect(hidden).toBe(missing);
  });

  it("names the garden's organization for its members, and for no one else", async () => {
    const { organization, managerId } = await organizationSetup();
    const memberId = await fixtures.user("Sam", "Chen");
    await fixtures.member(organization.id, memberId, "Viewer");
    const outsiderId = await fixtures.user("Sue", "Stranger");
    const garden = await fixtures.organizationGarden(organization.id, managerId);
    await updateGarden(managerId, garden.id, { isPublic: true });
    const own = await personal(managerId, "Mine");

    const asMember = await getGarden(memberId, garden.id);
    const asOutsider = await getGarden(outsiderId, garden.id);
    const ownGarden = await getGarden(managerId, own.id);
    const edited = await updateGarden(managerId, garden.id, { name: "Renamed" });

    expect(asMember.organizationName).toBe(organization.name);
    expect(edited.organizationName).toBe(organization.name);
    // A public garden reached by its link doesn't reveal which organization it belongs to.
    expect(asOutsider.organizationName).toBeNull();
    expect(ownGarden.organizationName).toBeNull();
  });
});

describe("listGardens", () => {
  it("lists the caller's personal gardens and the organization gardens they can view, and nothing else", async () => {
    const { organization, managerId } = await organizationSetup();
    const memberId = await fixtures.user("Sam", "Chen");
    await fixtures.member(organization.id, memberId, "Viewer");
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
    const noAccessId = await fixtures.user("Stu", "Dent");
    await fixtures.member(organization.id, noAccessId, "Contributor");
    const removedId = await fixtures.user("Rex", "Removed");
    await fixtures.member(organization.id, removedId, "Viewer", "removed");
    const garden = await fixtures.organizationGarden(organization.id, managerId);
    await fixtures.hideGardenFromRole(garden.id, "Contributor");

    expect((await listGardens(noAccessId, { limit: 10 })).items).toEqual([]);
    expect((await listGardens(removedId, { limit: 10 })).items).toEqual([]);
  });

  it("includes a garden a role can't view when the member has an override that can", async () => {
    const { organization, managerId } = await organizationSetup();
    const noAccessId = await fixtures.user("Stu", "Dent");
    const noAccess = await fixtures.member(organization.id, noAccessId, "Contributor");
    const garden = await fixtures.organizationGarden(organization.id, managerId);
    await fixtures.hideGardenFromRole(garden.id, "Contributor");
    await setGardenPermission(db, organization.id, {
      organizationMembershipId: noAccess.id,
      gardenId: garden.id,
      resourceRoleId: await roleId("Viewer"),
    });

    const listed = await listGardens(noAccessId, { limit: 10 });

    expect(listed.items.map((g) => [g.id, g.capabilities])).toEqual([[garden.id, ["view"]]]);
  });

  it("shows each garden with what the caller may do on it", async () => {
    const { organization, managerId } = await organizationSetup();
    const memberId = await fixtures.user("Sam", "Chen");
    await fixtures.member(organization.id, memberId, "Viewer");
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

describe("garden colours", () => {
  it("keeps the colour a garden is given, and clears it back to automatic", async () => {
    const userId = await fixtures.user();
    const created = await createGarden(userId, { name: "Back yard", color: "teal" });
    fixtures.trackGarden(created.id);
    expect(created.color).toBe("teal");
    expect((await updateGarden(userId, created.id, { color: "plum" })).color).toBe("plum");
    expect((await updateGarden(userId, created.id, { color: null })).color).toBeNull();
  });

  it("starts automatic when none is given", async () => {
    const userId = await fixtures.user();
    expect((await personal(userId)).color).toBeNull();
  });
});

describe("listGardens: what each garden says about itself", () => {
  it("gives its colour, its organization's name, and how many beds and unfinished plantings it has", async () => {
    const { organization, managerId } = await organizationSetup();
    const own = await personal(managerId, "Mine");
    await updateGarden(managerId, own.id, { color: "amber" });
    const shared = await fixtures.organizationGarden(organization.id, managerId);
    const bed = await addBed(managerId, own.id, { name: "Bed A" });
    await addBed(managerId, own.id, { name: "Bed B" });
    await db.insert(planting).values(
      (["active", "planned", "completed"] as const).map((status) => ({
        gardenBedId: bed.id,
        ...nextCell(bed.id),
        cropName: "Basil",
        plantedAt: new Date(),
        initialQuantity: "1",
        initialQuantityUnit: "plants",
        createdByUserId: managerId,
        status,
        endedAt: status === "completed" ? new Date() : null,
      })),
    );

    const listed = await listGardens(managerId, { limit: 10 });
    const byId = new Map(listed.items.map((g) => [g.id, g]));

    expect(byId.get(own.id)).toMatchObject({
      color: "amber",
      organizationName: null,
      bedCount: 2,
      currentPlantingCount: 2,
    });
    expect(byId.get(shared.id)).toMatchObject({
      color: null,
      organizationName: organization.name,
      bedCount: 0,
      currentPlantingCount: 0,
    });
  });
});

describe("listGardens: one organization", () => {
  it("lists only that organization's gardens, never personal ones or another organization's", async () => {
    const { organization, managerId } = await organizationSetup();
    const memberId = await fixtures.user("Sam", "Chen");
    await fixtures.member(organization.id, memberId, "Viewer");
    const shared = await fixtures.organizationGarden(organization.id, managerId);
    await personal(memberId, "Mine");
    const other = await organizationSetup();
    await fixtures.member(other.organization.id, memberId, "Viewer");
    await fixtures.organizationGarden(other.organization.id, other.managerId);

    const listed = await listGardens(memberId, { limit: 10, organizationId: organization.id });

    expect(listed.items.map((g) => g.id)).toEqual([shared.id]);
    expect(listed.items[0]?.capabilities).toEqual(["view"]);
  });

  it("includes a garden the member reaches only through an override", async () => {
    const { organization, managerId } = await organizationSetup();
    const noAccessId = await fixtures.user("Stu", "Dent");
    const noAccess = await fixtures.member(organization.id, noAccessId, "Contributor");
    const shared = await fixtures.organizationGarden(organization.id, managerId);
    const other = await fixtures.organizationGarden(organization.id, managerId);
    await fixtures.hideGardenFromRole(shared.id, "Contributor");
    await fixtures.hideGardenFromRole(other.id, "Contributor");
    await setGardenPermission(db, organization.id, {
      organizationMembershipId: noAccess.id,
      gardenId: shared.id,
      resourceRoleId: await roleId("Contributor"),
    });

    const listed = await listGardens(noAccessId, { limit: 10, organizationId: organization.id });

    expect(listed.items.map((g) => g.id)).toEqual([shared.id]);
    expect([...(listed.items[0]?.capabilities ?? [])].sort()).toEqual(CONTRIBUTOR);
  });

  it("gives a member whose role can't view the gardens an empty page", async () => {
    const { organization, managerId } = await organizationSetup();
    const noAccessId = await fixtures.user("Stu", "Dent");
    await fixtures.member(organization.id, noAccessId, "Contributor");
    const garden = await fixtures.organizationGarden(organization.id, managerId);
    await fixtures.hideGardenFromRole(garden.id, "Contributor");

    const listed = await listGardens(noAccessId, { limit: 10, organizationId: organization.id });

    expect(listed).toEqual({ items: [], next: null });
  });

  it("tells non-members, removed and invited members, and everyone asking about a missing organization that it isn't there", async () => {
    const { organization, managerId } = await organizationSetup();
    await fixtures.organizationGarden(organization.id, managerId);
    const removedId = await fixtures.user("Rex", "Removed");
    await fixtures.member(organization.id, removedId, "Viewer", "removed");
    const invitedId = await fixtures.user("Ira", "Invited");
    await fixtures.member(organization.id, invitedId, "Viewer", "invited");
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

describe("updateGarden", () => {
  it("renames a garden and changes its description, leaving everything else alone", async () => {
    const ownerId = await fixtures.user();
    const garden = await createGarden(ownerId, { name: "Back yard" });
    fixtures.trackGarden(garden.id);

    const updated = await updateGarden(ownerId, garden.id, {
      name: "Front yard",
      description: "By the road",
    });

    expect(updated).toMatchObject({
      id: garden.id,
      name: "Front yard",
      description: "By the road",
    });
    expect(updated.capabilities).toContain("edit_garden");
  });

  it("clears the description when told to", async () => {
    const ownerId = await fixtures.user();
    const garden = await createGarden(ownerId, { name: "Herbs", description: "By the door" });
    fixtures.trackGarden(garden.id);

    const updated = await updateGarden(ownerId, garden.id, { description: null });

    expect(updated.description).toBeNull();
  });

  it("lets the owner and a Manager edit an organization garden, and refuses a Viewer", async () => {
    const { organization, managerId } = await organizationSetup();
    const secondManagerId = await fixtures.user("Priya", "Nair");
    await fixtures.member(organization.id, secondManagerId, "Manager");
    const memberId = await fixtures.user("Sam", "Chen");
    await fixtures.member(organization.id, memberId, "Viewer");
    const garden = await fixtures.organizationGarden(organization.id, managerId);

    const asOwner = await updateGarden(managerId, garden.id, { name: "By the owner" });
    const asManager = await updateGarden(secondManagerId, garden.id, { name: "By a Manager" });
    const asMember = await errorStatus(updateGarden(memberId, garden.id, { name: "Nope" }));

    expect([asOwner.name, asManager.name, asMember]).toEqual(["By the owner", "By a Manager", 403]);
  });

  it("follows the garden override: a Manager with a Viewer override can't edit, a Viewer with a Manager override can", async () => {
    const { organization, managerId } = await organizationSetup();
    const secondManagerId = await fixtures.user("Priya", "Nair");
    const secondManager = await fixtures.member(organization.id, secondManagerId, "Manager");
    const memberId = await fixtures.user("Sam", "Chen");
    const member = await fixtures.member(organization.id, memberId, "Viewer");
    const garden = await fixtures.organizationGarden(organization.id, managerId);
    await setGardenPermission(db, organization.id, {
      organizationMembershipId: secondManager.id,
      gardenId: garden.id,
      resourceRoleId: await roleId("Viewer"),
    });
    await setGardenPermission(db, organization.id, {
      organizationMembershipId: member.id,
      gardenId: garden.id,
      resourceRoleId: await roleId("Manager"),
    });

    const asSecondManager = await errorStatus(
      updateGarden(secondManagerId, garden.id, { name: "Nope" }),
    );
    const asMember = await updateGarden(memberId, garden.id, { name: "Renamed" });

    expect(asSecondManager).toBe(403);
    expect(asMember.name).toBe("Renamed");
  });

  it("doesn't count a role an organization made for itself, even one named Manager", async () => {
    const { organization, managerId } = await organizationSetup();
    const [viewCapability] = await db.select().from(capability).where(eq(capability.key, "view"));
    const [custom] = await db
      .insert(resourceRole)
      .values({ organizationId: organization.id, name: "Manager", isMembershipRole: true })
      .returning();
    if (!viewCapability || !custom) throw new Error("Failed to set up the custom role");
    await db
      .insert(roleCapability)
      .values({ resourceRoleId: custom.id, capabilityId: viewCapability.id });
    const impostorId = await fixtures.user("Ivy", "Impostor");
    await db.insert(organizationMembership).values({
      organizationId: organization.id,
      userId: impostorId,
      resourceRoleId: custom.id,
      status: "active",
      joinedAt: new Date(),
    });
    const garden = await fixtures.organizationGarden(organization.id, managerId);

    const status = await errorStatus(updateGarden(impostorId, garden.id, { name: "Nope" }));

    expect(status).toBe(403);
  });

  it("tells anyone who can't see the garden that it doesn't exist, including other people's personal gardens", async () => {
    const { organization, managerId } = await organizationSetup();
    const removedId = await fixtures.user("Rex", "Removed");
    await fixtures.member(organization.id, removedId, "Manager", "removed");
    const invitedId = await fixtures.user("Ira", "Invited");
    await fixtures.member(organization.id, invitedId, "Manager", "invited");
    const outsiderId = await fixtures.user("Sue", "Stranger");
    const orgGarden = await fixtures.organizationGarden(organization.id, managerId);
    const ownersGarden = await personal(managerId);

    const statuses = await Promise.all([
      errorStatus(updateGarden(removedId, orgGarden.id, { name: "Nope" })),
      errorStatus(updateGarden(invitedId, orgGarden.id, { name: "Nope" })),
      errorStatus(updateGarden(outsiderId, orgGarden.id, { name: "Nope" })),
      errorStatus(updateGarden(outsiderId, ownersGarden.id, { name: "Nope" })),
      errorStatus(updateGarden(outsiderId, MISSING_ID, { name: "Nope" })),
    ]);

    expect(statuses).toEqual([404, 404, 404, 404, 404]);
  });
});

describe("deleteGarden", () => {
  it("deletes a personal garden and its beds", async () => {
    const ownerId = await fixtures.user();
    const garden = await personal(ownerId);
    const bed = await addBed(ownerId, garden.id, { name: "Tomatoes" });

    await deleteGarden(ownerId, garden.id);

    expect(await errorStatus(getGarden(ownerId, garden.id))).toBe(404);
    expect(await db.select().from(gardenBed).where(eq(gardenBed.id, bed.id))).toEqual([]);
  });

  it("lets the owner and a Manager delete an organization garden, and refuses a Viewer", async () => {
    const { organization, managerId } = await organizationSetup();
    const secondManagerId = await fixtures.user("Priya", "Nair");
    await fixtures.member(organization.id, secondManagerId, "Manager");
    const memberId = await fixtures.user("Sam", "Chen");
    await fixtures.member(organization.id, memberId, "Viewer");
    const first = await fixtures.organizationGarden(organization.id, managerId);
    const second = await fixtures.organizationGarden(organization.id, managerId);

    const asMember = await errorStatus(deleteGarden(memberId, first.id));
    await deleteGarden(managerId, first.id);
    await deleteGarden(secondManagerId, second.id);

    expect(asMember).toBe(403);
    expect(await errorStatus(getGarden(managerId, first.id))).toBe(404);
    expect(await errorStatus(getGarden(managerId, second.id))).toBe(404);
  });

  it("follows the garden override, like editing", async () => {
    const { organization, managerId } = await organizationSetup();
    const secondManagerId = await fixtures.user("Priya", "Nair");
    const secondManager = await fixtures.member(organization.id, secondManagerId, "Manager");
    const memberId = await fixtures.user("Sam", "Chen");
    const member = await fixtures.member(organization.id, memberId, "Viewer");
    const garden = await fixtures.organizationGarden(organization.id, managerId);
    await setGardenPermission(db, organization.id, {
      organizationMembershipId: secondManager.id,
      gardenId: garden.id,
      resourceRoleId: await roleId("Viewer"),
    });
    await setGardenPermission(db, organization.id, {
      organizationMembershipId: member.id,
      gardenId: garden.id,
      resourceRoleId: await roleId("Manager"),
    });

    const asSecondManager = await errorStatus(deleteGarden(secondManagerId, garden.id));
    await deleteGarden(memberId, garden.id);

    expect(asSecondManager).toBe(403);
    expect(await errorStatus(getGarden(managerId, garden.id))).toBe(404);
  });

  it("tells anyone who can't see the garden that it doesn't exist, and leaves it alone", async () => {
    const { organization, managerId } = await organizationSetup();
    const removedId = await fixtures.user("Rex", "Removed");
    await fixtures.member(organization.id, removedId, "Manager", "removed");
    const outsiderId = await fixtures.user("Sue", "Stranger");
    const orgGarden = await fixtures.organizationGarden(organization.id, managerId);
    const ownersGarden = await personal(managerId);

    const statuses = await Promise.all([
      errorStatus(deleteGarden(removedId, orgGarden.id)),
      errorStatus(deleteGarden(outsiderId, orgGarden.id)),
      errorStatus(deleteGarden(outsiderId, ownersGarden.id)),
      errorStatus(deleteGarden(outsiderId, MISSING_ID)),
    ]);

    expect(statuses).toEqual([404, 404, 404, 404]);
    expect((await getGarden(managerId, orgGarden.id)).id).toBe(orgGarden.id);
    expect((await getGarden(managerId, ownersGarden.id)).id).toBe(ownersGarden.id);
  });

  it("says 404 when the garden is already gone", async () => {
    const ownerId = await fixtures.user();
    const garden = await personal(ownerId);
    await deleteGarden(ownerId, garden.id);

    expect(await errorStatus(deleteGarden(ownerId, garden.id))).toBe(404);
  });
});
