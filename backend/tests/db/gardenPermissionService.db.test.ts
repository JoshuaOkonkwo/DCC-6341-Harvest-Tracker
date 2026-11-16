import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { garden } from "../../src/db/schema/index.js";
import { findBuiltInRole } from "../../src/repositories/resourceRoleRepository.js";
import {
  listGardenOverrides,
  removeGardenOverride,
  setGardenOverride,
  setGardenRoleAccess,
} from "../../src/services/gardenPermissionService.js";
import { getGarden, listGardens } from "../../src/services/gardenService.js";
import { errorMessage, errorStatus } from "./support/errors.js";
import { createFixtures } from "./support/fixtures.js";

const fixtures = createFixtures();
afterEach(() => fixtures.cleanup());

const MISSING_ID = "00000000-0000-4000-8000-000000000000";

async function roleId(name: string) {
  const role = await findBuiltInRole(db, name);
  if (!role) throw new Error(`Built-in role ${name} is missing`);
  return role.id;
}

async function setup() {
  const managerId = await fixtures.user("Maya", "Lopez");
  const { organization } = await fixtures.organizationWithManager(managerId);
  const memberUserId = await fixtures.user("Sam", "Chen");
  const membership = await fixtures.member(organization.id, memberUserId, "Viewer");
  const orgGarden = await fixtures.organizationGarden(organization.id, managerId);
  return { organization, managerId, memberUserId, membership, garden: orgGarden };
}

describe("setGardenOverride", () => {
  it("gives a member a role on one garden, and a second call replaces it", async () => {
    const { managerId, memberUserId, membership, garden: orgGarden } = await setup();

    await setGardenOverride(managerId, orgGarden.id, membership.id, await roleId("Contributor"));
    await setGardenOverride(managerId, orgGarden.id, membership.id, await roleId("Viewer"));
    const listed = await listGardenOverrides(managerId, orgGarden.id);

    expect(listed.map((o) => [o.userId, o.roleName])).toEqual([[memberUserId, "Viewer"]]);
  });

  it("returns the override it set", async () => {
    const { managerId, membership, garden: orgGarden } = await setup();

    const override = await setGardenOverride(
      managerId,
      orgGarden.id,
      membership.id,
      await roleId("Contributor"),
    );

    expect(override).toMatchObject({ membershipId: membership.id, roleName: "Contributor" });
  });

  it("can take a garden away from one person, whatever their role's default there", async () => {
    const { managerId, memberUserId, membership, garden: orgGarden } = await setup();
    await setGardenRoleAccess(
      managerId,
      orgGarden.id,
      await roleId("Viewer"),
      await roleId("Contributor"),
    );

    const override = await setGardenOverride(managerId, orgGarden.id, membership.id, null);

    expect(override).toMatchObject({ membershipId: membership.id, roleId: null, roleName: null });
    expect(await errorStatus(getGarden(memberUserId, orgGarden.id))).toBe(404);
    expect((await listGardens(memberUserId, { limit: 10 })).items).toEqual([]);
  });

  it("gives the garden back when the no-access setting is removed", async () => {
    const { managerId, memberUserId, membership, garden: orgGarden } = await setup();
    await setGardenOverride(managerId, orgGarden.id, membership.id, null);

    await removeGardenOverride(managerId, orgGarden.id, membership.id);

    expect((await getGarden(memberUserId, orgGarden.id)).capabilities).toEqual(["view"]);
  });

  it("refuses callers without manage_permissions, outsiders, and gardens they can't see", async () => {
    const { memberUserId, membership, garden: orgGarden } = await setup();
    const other = await setup();
    const [personalGarden] = await db
      .insert(garden)
      .values({
        ownerUserId: other.managerId,
        name: "Back yard",
        createdByUserId: other.managerId,
      })
      .returning();
    if (!personalGarden) throw new Error("Failed to create test garden");
    const contributor = await roleId("Contributor");

    const asMember = await errorStatus(
      setGardenOverride(memberUserId, orgGarden.id, membership.id, contributor),
    );
    const asOutsider = await errorStatus(
      setGardenOverride(other.managerId, orgGarden.id, membership.id, contributor),
    );
    const personal = await errorStatus(
      setGardenOverride(other.managerId, personalGarden.id, other.membership.id, contributor),
    );
    const unknown = await errorStatus(
      setGardenOverride(other.managerId, MISSING_ID, other.membership.id, contributor),
    );
    await db.delete(garden).where(eq(garden.id, personalGarden.id));

    expect([asMember, asOutsider, personal, unknown]).toEqual([403, 404, 404, 404]);
  });

  it("only applies to active members of the same organization", async () => {
    const { organization, managerId, garden: orgGarden } = await setup();
    const other = await setup();
    const removed = await fixtures.member(
      organization.id,
      await fixtures.user("Rex", "Removed"),
      "Viewer",
      "removed",
    );
    const invited = await fixtures.member(
      organization.id,
      await fixtures.user("Ira", "Invited"),
      "Viewer",
      "invited",
    );
    const contributor = await roleId("Contributor");

    const statuses = await Promise.all(
      [removed.id, invited.id, other.membership.id, MISSING_ID].map((membershipId) =>
        errorStatus(setGardenOverride(managerId, orgGarden.id, membershipId, contributor)),
      ),
    );

    expect(statuses).toEqual([404, 404, 404, 404]);
  });

  it("refuses a role that doesn't exist", async () => {
    const { managerId, membership, garden: orgGarden } = await setup();

    expect(
      await errorStatus(setGardenOverride(managerId, orgGarden.id, membership.id, MISSING_ID)),
    ).toBe(400);
  });
});

describe("listGardenOverrides", () => {
  it("is for members who manage permissions only", async () => {
    const { memberUserId, garden: orgGarden } = await setup();

    expect(await errorStatus(listGardenOverrides(memberUserId, orgGarden.id))).toBe(403);
  });
});

describe("removeGardenOverride", () => {
  it("removes an override, and says 404 when there is none", async () => {
    const { managerId, membership, garden: orgGarden } = await setup();
    await setGardenOverride(managerId, orgGarden.id, membership.id, await roleId("Contributor"));

    await removeGardenOverride(managerId, orgGarden.id, membership.id);
    const again = await errorStatus(removeGardenOverride(managerId, orgGarden.id, membership.id));

    expect(await listGardenOverrides(managerId, orgGarden.id)).toEqual([]);
    expect(again).toBe(404);
  });

  it("refuses callers without manage_permissions", async () => {
    const { managerId, memberUserId, membership, garden: orgGarden } = await setup();
    await setGardenOverride(managerId, orgGarden.id, membership.id, await roleId("Contributor"));

    expect(await errorStatus(removeGardenOverride(memberUserId, orgGarden.id, membership.id))).toBe(
      403,
    );
    expect(await listGardenOverrides(managerId, orgGarden.id)).toHaveLength(1);
  });
});

describe("what an outsider can learn about gardens", () => {
  it("is the same whether a garden belongs to another organization or doesn't exist", async () => {
    const { garden: orgGarden } = await setup();
    const other = await setup();
    const viewer = await roleId("Viewer");

    const existsElsewhere = await errorMessage(
      setGardenOverride(other.managerId, orgGarden.id, other.membership.id, viewer),
    );
    const doesNotExist = await errorMessage(
      setGardenOverride(other.managerId, MISSING_ID, other.membership.id, viewer),
    );

    expect(existsElsewhere).toBeDefined();
    expect(existsElsewhere).toBe(doesNotExist);
  });
});
