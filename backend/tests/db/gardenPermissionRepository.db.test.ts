import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { garden, resourceRole } from "../../src/db/schema/index.js";
import {
  deleteGardenPermissionsForMembership,
  listGardenPermissions,
  removeGardenPermission,
  setGardenPermission,
} from "../../src/repositories/gardenPermissionRepository.js";
import { findBuiltInRole } from "../../src/repositories/resourceRoleRepository.js";
import { createFixtures } from "./support/fixtures.js";

const fixtures = createFixtures();
afterEach(() => fixtures.cleanup());

async function roleId(name: string) {
  const role = await findBuiltInRole(db, name);
  if (!role) throw new Error(`Built-in role ${name} is missing`);
  return role.id;
}

async function setup() {
  const managerId = await fixtures.user();
  const { organization } = await fixtures.organizationWithManager(managerId);
  const memberId = await fixtures.user("Sam", "Chen");
  const membership = await fixtures.member(organization.id, memberId, "Member");
  const orgGarden = await fixtures.organizationGarden(organization.id, managerId);
  return { organization, managerId, memberId, membership, garden: orgGarden };
}

describe("garden permissions", () => {
  it("give a member a role on one garden, and setting it again replaces the role", async () => {
    const { organization, membership, garden: orgGarden, memberId } = await setup();

    const first = await setGardenPermission(db, organization.id, {
      organizationMembershipId: membership.id,
      gardenId: orgGarden.id,
      resourceRoleId: await roleId("Contributor"),
    });
    const second = await setGardenPermission(db, organization.id, {
      organizationMembershipId: membership.id,
      gardenId: orgGarden.id,
      resourceRoleId: await roleId("Viewer"),
    });
    const permissions = await listGardenPermissions(db, organization.id, orgGarden.id);

    expect([first, second]).toEqual([true, true]);
    expect(permissions.map((p) => [p.userId, p.membershipId, p.roleName])).toEqual([
      [memberId, membership.id, "Viewer"],
    ]);
  });

  it("can be removed one at a time", async () => {
    const { organization, membership, garden: orgGarden } = await setup();
    await setGardenPermission(db, organization.id, {
      organizationMembershipId: membership.id,
      gardenId: orgGarden.id,
      resourceRoleId: await roleId("Contributor"),
    });

    const removed = await removeGardenPermission(db, organization.id, membership.id, orgGarden.id);
    const removedAgain = await removeGardenPermission(
      db,
      organization.id,
      membership.id,
      orgGarden.id,
    );

    expect([removed, removedAgain]).toEqual([true, false]);
    expect(await listGardenPermissions(db, organization.id, orgGarden.id)).toEqual([]);
  });

  it("can all be removed for one membership without touching anyone else's", async () => {
    const { organization, managerId, membership, garden: orgGarden } = await setup();
    const secondGarden = await fixtures.organizationGarden(organization.id, managerId);
    const otherMember = await fixtures.member(
      organization.id,
      await fixtures.user("Priya", "Nair"),
      "Member",
    );
    const contributor = await roleId("Contributor");
    for (const gardenId of [orgGarden.id, secondGarden.id]) {
      await setGardenPermission(db, organization.id, {
        organizationMembershipId: membership.id,
        gardenId,
        resourceRoleId: contributor,
      });
    }
    await setGardenPermission(db, organization.id, {
      organizationMembershipId: otherMember.id,
      gardenId: orgGarden.id,
      resourceRoleId: contributor,
    });

    await deleteGardenPermissionsForMembership(db, membership.id);

    expect(
      (await listGardenPermissions(db, organization.id, orgGarden.id)).map((p) => p.membershipId),
    ).toEqual([otherMember.id]);
    expect(await listGardenPermissions(db, organization.id, secondGarden.id)).toEqual([]);
  });
});

describe("garden permissions stay inside one organization", () => {
  async function otherOrganization() {
    const otherManagerId = await fixtures.user("Priya", "Nair");
    const { organization, managerMembership } =
      await fixtures.organizationWithManager(otherManagerId);
    const otherGarden = await fixtures.organizationGarden(organization.id, otherManagerId);
    return { otherManagerId, organization, managerMembership, otherGarden };
  }

  it("refuses a garden that belongs to another organization", async () => {
    const { organization, membership } = await setup();
    const { otherGarden } = await otherOrganization();

    const written = await setGardenPermission(db, organization.id, {
      organizationMembershipId: membership.id,
      gardenId: otherGarden.id,
      resourceRoleId: await roleId("Viewer"),
    });

    expect(written).toBe(false);
    expect(await listGardenPermissions(db, organization.id, otherGarden.id)).toEqual([]);
  });

  it("refuses a membership that belongs to another organization", async () => {
    const { organization, garden: orgGarden } = await setup();
    const { managerMembership } = await otherOrganization();

    const written = await setGardenPermission(db, organization.id, {
      organizationMembershipId: managerMembership.id,
      gardenId: orgGarden.id,
      resourceRoleId: await roleId("Viewer"),
    });

    expect(written).toBe(false);
  });

  it("refuses a personal garden", async () => {
    const { organization, membership, managerId } = await setup();
    const [personalGarden] = await db
      .insert(garden)
      .values({ ownerUserId: managerId, name: "Back yard", createdByUserId: managerId })
      .returning();
    if (!personalGarden) throw new Error("Failed to create test garden");

    const written = await setGardenPermission(db, organization.id, {
      organizationMembershipId: membership.id,
      gardenId: personalGarden.id,
      resourceRoleId: await roleId("Viewer"),
    });
    await db.delete(garden).where(eq(garden.id, personalGarden.id));

    expect(written).toBe(false);
  });

  it("refuses a custom role that belongs to another organization", async () => {
    const { organization, membership, garden: orgGarden } = await setup();
    const { organization: other, otherManagerId } = await otherOrganization();
    const [customRole] = await db
      .insert(resourceRole)
      .values({
        organizationId: other.id,
        name: "Volunteer",
        isMembershipRole: false,
        createdByUserId: otherManagerId,
      })
      .returning();
    if (!customRole) throw new Error("Failed to create test role");

    const written = await setGardenPermission(db, organization.id, {
      organizationMembershipId: membership.id,
      gardenId: orgGarden.id,
      resourceRoleId: customRole.id,
    });

    expect(written).toBe(false);
  });

  it("neither lists nor removes another organization's overrides", async () => {
    const { organization, membership, garden: orgGarden } = await setup();
    await setGardenPermission(db, organization.id, {
      organizationMembershipId: membership.id,
      gardenId: orgGarden.id,
      resourceRoleId: await roleId("Viewer"),
    });
    const { organization: other } = await otherOrganization();

    const listed = await listGardenPermissions(db, other.id, orgGarden.id);
    const removed = await removeGardenPermission(db, other.id, membership.id, orgGarden.id);

    expect(listed).toEqual([]);
    expect(removed).toBe(false);
    expect(await listGardenPermissions(db, organization.id, orgGarden.id)).toHaveLength(1);
  });
});
