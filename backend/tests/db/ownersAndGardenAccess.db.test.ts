import { readFileSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { organization as organizationTable } from "../../src/db/schema/index.js";
import { setGardenPermission } from "../../src/repositories/gardenPermissionRepository.js";
import { findMembershipByUser } from "../../src/repositories/organizationMemberRepository.js";
import { findBuiltInRole } from "../../src/repositories/resourceRoleRepository.js";
import {
  getGardenBed,
  getGardenBedByQrIdentifier,
  updateGardenBed,
} from "../../src/services/gardenBedService.js";
import {
  listGardenRoleAccess,
  removeGardenRoleAccess,
  setGardenOverride,
  setGardenRoleAccess,
} from "../../src/services/gardenPermissionService.js";
import {
  createGarden,
  getGarden,
  listGardens,
  updateGarden,
} from "../../src/services/gardenService.js";
import { createOrganizationInvite } from "../../src/services/organizationInviteService.js";
import {
  changeMemberRole,
  leaveOrganization,
  listOrganizationMembers,
  transferOwnership,
} from "../../src/services/organizationMemberService.js";
import { getOrganization, updateOrganization } from "../../src/services/organizationService.js";
import { addBed } from "./support/beds.js";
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

// An organization owned by Maya, with a second Manager, a Contributor, and a Viewer, and one garden.
async function setup(organizationType: "standard" | "educational" = "standard") {
  const ownerId = await fixtures.user("Maya", "Lopez");
  const { organization } = await fixtures.organizationWithManager(ownerId, { organizationType });
  const top = organizationType === "standard" ? "Manager" : "Educator";
  const middle = organizationType === "standard" ? "Contributor" : "Student";
  const managerId = await fixtures.user("Priya", "Nair");
  const manager = await fixtures.member(organization.id, managerId, top);
  const contributorId = await fixtures.user("Lee", "Park");
  const contributor = await fixtures.member(organization.id, contributorId, middle);
  const viewerId = await fixtures.user("Sam", "Chen");
  const viewer = await fixtures.member(organization.id, viewerId, "Viewer");
  const garden = await fixtures.organizationGarden(organization.id, ownerId);
  return {
    organization,
    garden,
    ownerId,
    managerId,
    manager,
    contributorId,
    contributor,
    viewerId,
    viewer,
  };
}

describe("owner backfill", () => {
  const backfill = readFileSync(
    new URL("../../drizzle/0017_move-to-fixed-roles-and-owners.sql", import.meta.url),
    "utf8",
  ).split("--> statement-breakpoint")[0]!;
  const rollback = new Error("roll back the owner backfill test");

  it.each(["active", "removed"] as const)(
    "keeps an active creator, or picks the earliest active manager when the creator is %s",
    async (status) => {
      const { organization, ownerId, managerId } = await setup();
      const laterManagerId = await fixtures.user("Later", "Manager");
      await fixtures.member(organization.id, laterManagerId, "Manager");
      let owner: string | undefined;
      try {
        await db.transaction(async (tx) => {
          await tx.execute(sql`alter table organization alter column owner_user_id drop not null`);
          await tx.execute(
            sql`update organization set owner_user_id = null where id = ${organization.id}`,
          );
          await tx.execute(sql`update organization_membership set status = ${status}
            where organization_id = ${organization.id} and user_id = ${ownerId}`);
          // Explicit dates make the fallback order independent of fixture timing.
          await tx.execute(sql`update organization_membership set created_at = '2020-01-01T00:00:00Z'
            where organization_id = ${organization.id} and user_id = ${managerId}`);
          await tx.execute(sql.raw(backfill));
          const [row] = await tx
            .select()
            .from(organizationTable)
            .where(eq(organizationTable.id, organization.id));
          owner = row?.ownerUserId;
          throw rollback;
        });
      } catch (error) {
        if (error !== rollback) throw error;
      }
      expect(owner).toBe(status === "active" ? ownerId : managerId);
    },
  );

  // Migration 0018 then makes the owner required, so the backfill must never leave it empty.
  it("keeps the creator when they left and no active manager is left either", async () => {
    const { organization, ownerId } = await setup();
    let owner: string | null | undefined;
    try {
      await db.transaction(async (tx) => {
        await tx.execute(sql`alter table organization alter column owner_user_id drop not null`);
        await tx.execute(
          sql`update organization set owner_user_id = null where id = ${organization.id}`,
        );
        await tx.execute(sql`update organization_membership set status = 'removed'
          where organization_id = ${organization.id}`);
        await tx.execute(sql.raw(backfill));
        const [row] = await tx
          .select()
          .from(organizationTable)
          .where(eq(organizationTable.id, organization.id));
        owner = row?.ownerUserId;
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
    expect(owner).toBe(ownerId);
  });
});

describe("owners", () => {
  it("makes the creator the owner, who holds every capability", async () => {
    const { organization, ownerId, managerId } = await setup();

    const asOwner = await getOrganization(ownerId, organization.id);
    const asManager = await getOrganization(managerId, organization.id);

    expect(asOwner).toMatchObject({ ownerUserId: ownerId, isOwner: true });
    expect(asOwner.capabilities).toContain("submit_activity");
    expect(asManager.isOwner).toBe(false);
    expect(asManager.capabilities).not.toContain("submit_activity");
  });

  it("makes an educational organization's creator an Educator", async () => {
    const { organization, ownerId } = await setup("educational");

    expect((await getOrganization(ownerId, organization.id)).role.name).toBe("Educator");
  });

  it("marks the owner in the member list and says who the caller may change", async () => {
    const { organization, ownerId, managerId, viewerId } = await setup();

    const { items } = await listOrganizationMembers(managerId, organization.id, PAGE);
    const byUser = new Map(items.map((member) => [member.userId, member]));

    expect(byUser.get(ownerId)).toMatchObject({ isOwner: true, canChange: false });
    expect(byUser.get(managerId)).toMatchObject({ isOwner: false, canChange: false });
    expect(byUser.get(viewerId)).toMatchObject({ isOwner: false, canChange: true });
  });

  it("hands ownership to another member, who becomes the top role, and lets the old owner leave", async () => {
    const { organization, ownerId, viewerId, viewer } = await setup();

    const membership = await transferOwnership(ownerId, organization.id, viewer.id);
    const after = await getOrganization(viewerId, organization.id);
    await leaveOrganization(ownerId, organization.id);

    expect(membership.roleName).toBe("Manager");
    expect(after).toMatchObject({ ownerUserId: viewerId, isOwner: true });
    expect((await findMembershipByUser(db, organization.id, ownerId))?.status).toBe("removed");
  });

  it("lets only the owner transfer, and only to an active member other than themselves", async () => {
    const { organization, ownerId, managerId, viewer } = await setup();
    const removedId = await fixtures.user("Rex", "Removed");
    const removed = await fixtures.member(organization.id, removedId, "Viewer", "removed");
    const ownerMembership = await findMembershipByUser(db, organization.id, ownerId);

    const byManager = await errorStatus(transferOwnership(managerId, organization.id, viewer.id));
    const toRemoved = await errorStatus(transferOwnership(ownerId, organization.id, removed.id));
    const toSelf = await errorStatus(
      transferOwnership(ownerId, organization.id, ownerMembership!.id),
    );

    expect([byManager, toRemoved, toSelf]).toEqual([403, 404, 400]);
  });

  it("keeps the owner's access no matter what their role is changed to on a garden", async () => {
    const { organization, garden, ownerId } = await setup();
    const owner = await findMembershipByUser(db, organization.id, ownerId);
    await setGardenPermission(db, organization.id, {
      organizationMembershipId: owner!.id,
      gardenId: garden.id,
      resourceRoleId: await roleId("Viewer"),
    });

    expect((await getGarden(ownerId, garden.id)).capabilities).toContain("edit_garden");
  });
});

describe("the ladder", () => {
  it("lets a manager invite people as Manager, but not as a role above their own", async () => {
    const { organization, managerId } = await setup();

    const invite = await createOrganizationInvite(managerId, organization.id, {
      resourceRoleId: await roleId("Manager"),
    });

    expect(invite.token).toBeTruthy();
  });

  it("doesn't let a manager change a peer's garden access", async () => {
    const { organization, garden, managerId, ownerId } = await setup();
    const peerId = await fixtures.user("Ann", "Peer");
    const peer = await fixtures.member(organization.id, peerId, "Manager");

    const byPeer = await errorStatus(
      setGardenOverride(managerId, garden.id, peer.id, await roleId("Viewer")),
    );
    const byOwner = await setGardenOverride(ownerId, garden.id, peer.id, await roleId("Viewer"));

    expect(byPeer).toBe(403);
    expect(byOwner.roleName).toBe("Viewer");
  });

  it("only gives Viewer or Contributor as a member's garden access", async () => {
    const { garden, ownerId, viewer } = await setup();

    const status = await errorStatus(
      setGardenOverride(ownerId, garden.id, viewer.id, await roleId("Manager")),
    );

    expect(status).toBe(400);
  });

  it("lets a manager promote someone to Manager", async () => {
    const { managerId, viewer } = await setup();

    const promoted = await changeMemberRole(managerId, viewer.id, await roleId("Manager"));

    expect(promoted.roleName).toBe("Manager");
  });
});

describe("garden access by role", () => {
  it("lists each role with no override until one is set", async () => {
    const { garden, ownerId } = await setup();

    const access = await listGardenRoleAccess(ownerId, garden.id);

    expect(access.map((a) => [a.roleName, a.override, a.canChange])).toEqual([
      ["Manager", null, true],
      ["Contributor", null, true],
      ["Viewer", null, true],
    ]);
  });

  it("lets a manager change roles below theirs, but not their own", async () => {
    const { garden, managerId } = await setup();

    const access = await listGardenRoleAccess(managerId, garden.id);
    const managerRow = access.find((a) => a.roleName === "Manager");
    const tryOwn = await errorStatus(
      setGardenRoleAccess(managerId, garden.id, managerRow!.roleId, null),
    );

    expect(access.map((a) => a.canChange)).toEqual([false, true, true]);
    expect(tryOwn).toBe(403);
  });

  it("makes everyone in a role act as another role on one garden", async () => {
    const { garden, ownerId, contributorId } = await setup();
    const bed = await addBed(ownerId, garden.id, { name: "Bed A" });

    await setGardenRoleAccess(
      ownerId,
      garden.id,
      await roleId("Contributor"),
      await roleId("Viewer"),
    );

    expect((await getGarden(contributorId, garden.id)).capabilities).toEqual(["view"]);
    expect(await errorStatus(updateGardenBed(contributorId, bed.id, { name: "Nope" }))).toBe(403);
  });

  it("can take a role's access away entirely, hiding the garden from it", async () => {
    const { organization, garden, ownerId, viewerId } = await setup();

    await setGardenRoleAccess(ownerId, garden.id, await roleId("Viewer"), null);

    expect(await errorStatus(getGarden(viewerId, garden.id))).toBe(404);
    const listed = await listGardens(viewerId, { ...PAGE, organizationId: organization.id });
    expect(listed.items).toEqual([]);
  });

  it("puts a member's own override ahead of their role's", async () => {
    const { garden, ownerId, viewerId, viewer } = await setup();
    await setGardenRoleAccess(ownerId, garden.id, await roleId("Viewer"), null);
    await setGardenOverride(ownerId, garden.id, viewer.id, await roleId("Contributor"));

    expect((await getGarden(viewerId, garden.id)).capabilities).toContain("edit_bed");
  });

  it("goes back to the role's own access once the override is removed", async () => {
    const { garden, ownerId, viewerId } = await setup();
    const viewerRole = await roleId("Viewer");
    await setGardenRoleAccess(ownerId, garden.id, viewerRole, null);

    await removeGardenRoleAccess(ownerId, garden.id, viewerRole);

    expect((await getGarden(viewerId, garden.id)).capabilities).toEqual(["view"]);
  });

  it("only gives Viewer, Contributor, or no access", async () => {
    const { garden, ownerId } = await setup();

    const status = await errorStatus(
      setGardenRoleAccess(ownerId, garden.id, await roleId("Viewer"), await roleId("Manager")),
    );

    expect(status).toBe(400);
  });

  it("is refused to people who don't manage permissions", async () => {
    const { garden, contributorId } = await setup();

    expect(await errorStatus(listGardenRoleAccess(contributorId, garden.id))).toBe(403);
  });

  it("offers managing access in the garden's capabilities only to those who can", async () => {
    const { garden, managerId, contributorId } = await setup();

    expect((await getGarden(managerId, garden.id)).capabilities).toContain("manage_permissions");
    expect((await getGarden(contributorId, garden.id)).capabilities).not.toContain(
      "manage_permissions",
    );
  });
});

describe("creating gardens", () => {
  it("takes create_garden, which Contributors don't have", async () => {
    const { organization, contributorId, managerId } = await setup();

    const status = await errorStatus(
      createGarden(contributorId, { name: "Nope", organizationId: organization.id }),
    );
    const made = await createGarden(managerId, { name: "Yes", organizationId: organization.id });
    fixtures.trackGarden(made.id);

    expect(status).toBe(403);
    expect(made.isPublic).toBe(false);
  });
});

describe("public gardens", () => {
  it("can be viewed by anyone signed in, but not changed", async () => {
    const ownerId = await fixtures.user("Maya", "Lopez");
    const strangerId = await fixtures.user("Sue", "Stranger");
    const garden = await createGarden(ownerId, { name: "Front yard", isPublic: true });
    fixtures.trackGarden(garden.id);
    const bed = await addBed(ownerId, garden.id, { name: "Bed A" });

    expect((await getGarden(strangerId, garden.id)).capabilities).toEqual(["view"]);
    expect((await getGardenBed(strangerId, bed.id)).id).toBe(bed.id);
    expect((await getGardenBedByQrIdentifier(strangerId, bed.qrIdentifier)).id).toBe(bed.id);
    expect(await errorStatus(updateGardenBed(strangerId, bed.id, { name: "Nope" }))).toBe(403);
    expect(await errorStatus(updateGarden(strangerId, garden.id, { name: "Nope" }))).toBe(403);
  });

  it("are never listed for people who don't otherwise have access", async () => {
    const ownerId = await fixtures.user("Maya", "Lopez");
    const strangerId = await fixtures.user("Sue", "Stranger");
    const garden = await createGarden(ownerId, { name: "Front yard", isPublic: true });
    fixtures.trackGarden(garden.id);

    expect((await listGardens(strangerId, PAGE)).items).toEqual([]);
  });

  it("start private, and can be made public and private again by someone with edit_garden", async () => {
    const ownerId = await fixtures.user("Maya", "Lopez");
    const strangerId = await fixtures.user("Sue", "Stranger");
    const garden = await createGarden(ownerId, { name: "Front yard" });
    fixtures.trackGarden(garden.id);

    const before = await errorStatus(getGarden(strangerId, garden.id));
    await updateGarden(ownerId, garden.id, { isPublic: true });
    const during = (await getGarden(strangerId, garden.id)).id;
    await updateGarden(ownerId, garden.id, { isPublic: false });
    const after = await errorStatus(getGarden(strangerId, garden.id));

    expect([before, during, after]).toEqual([404, garden.id, 404]);
  });

  it("let an organization garden be viewed outside the organization, and by a role without access", async () => {
    const { garden, ownerId, viewerId } = await setup();
    const strangerId = await fixtures.user("Sue", "Stranger");
    await setGardenRoleAccess(ownerId, garden.id, await roleId("Viewer"), null);
    await updateGarden(ownerId, garden.id, { isPublic: true });

    expect((await getGarden(strangerId, garden.id)).capabilities).toEqual(["view"]);
    expect((await getGarden(viewerId, garden.id)).capabilities).toEqual(["view"]);
  });
});

describe("becoming educational", () => {
  it("moves Managers to Educator and Contributors to Student, and keeps Viewers", async () => {
    const { organization, ownerId, managerId, contributorId, viewerId, garden } = await setup();
    await setGardenRoleAccess(
      ownerId,
      garden.id,
      await roleId("Contributor"),
      await roleId("Viewer"),
    );

    await updateOrganization(ownerId, organization.id, { organizationType: "educational" });

    const roleOf = async (userId: string) =>
      (await findMembershipByUser(db, organization.id, userId))?.roleName;
    expect(await roleOf(ownerId)).toBe("Educator");
    expect(await roleOf(managerId)).toBe("Educator");
    expect(await roleOf(contributorId)).toBe("Student");
    expect(await roleOf(viewerId)).toBe("Viewer");
    const access = await listGardenRoleAccess(ownerId, garden.id);
    expect(access.find((a) => a.roleName === "Student")?.override?.accessRoleName).toBe("Viewer");
  });

  it("won't go back to standard", async () => {
    const { organization, ownerId } = await setup("educational");

    const message = await errorMessage(
      updateOrganization(ownerId, organization.id, { organizationType: "standard" }),
    );

    expect(message).toBe("An educational organization can't be changed back to standard.");
  });
});
