import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { inTransaction } from "../../src/repositories/executor.js";
import {
  lockOrganization,
  updateMembershipRole,
} from "../../src/repositories/organizationMemberRepository.js";
import { findBuiltInRole } from "../../src/repositories/resourceRoleRepository.js";
import {
  createOrganizationInvite,
  listOrganizationInvites,
  revokeOrganizationInvite,
} from "../../src/services/organizationInviteService.js";
import { errorMessage, errorStatus } from "./support/errors.js";
import { createFixtures } from "./support/fixtures.js";

const fixtures = createFixtures();
afterEach(() => fixtures.cleanup());

const DAY = 24 * 60 * 60 * 1000;

async function roleId(name: string) {
  const role = await findBuiltInRole(db, name);
  if (!role) throw new Error(`Built-in role ${name} is missing`);
  return role.id;
}

async function simpleOrganization(organizationType: "standard" | "educational" = "standard") {
  const managerId = await fixtures.user("Maya", "Lopez");
  const { organization } = await fixtures.organizationWithManager(managerId, { organizationType });
  const memberUserId = await fixtures.user("Sam", "Chen");
  await fixtures.member(organization.id, memberUserId, "Viewer");
  return { organization, managerId, memberUserId };
}

describe("createOrganizationInvite", () => {
  it("creates an invite for the chosen role that expires after 7 days unless told otherwise", async () => {
    const { organization, managerId } = await simpleOrganization();
    const before = Date.now();

    const invite = await createOrganizationInvite(managerId, organization.id, {
      resourceRoleId: await roleId("Viewer"),
      maxUses: 3,
    });

    expect(invite.token).toMatch(/^[A-HJ-NP-Z2-9]{10}$/);
    expect(invite).toMatchObject({
      organizationId: organization.id,
      maxUses: 3,
      useCount: 0,
      revokedAt: null,
      createdByUserId: managerId,
    });
    const lifetime = (invite.expiresAt?.getTime() ?? 0) - before;
    expect(lifetime).toBeGreaterThan(7 * DAY - 60_000);
    expect(lifetime).toBeLessThan(7 * DAY + 60_000);
  });

  it.each([
    ["1d", 1 * DAY],
    ["30d", 30 * DAY],
  ] as const)("supports the %s expiry", async (expiresIn, expectedMs) => {
    const { organization, managerId } = await simpleOrganization();
    const before = Date.now();

    const invite = await createOrganizationInvite(managerId, organization.id, {
      resourceRoleId: await roleId("Viewer"),
      expiresIn,
    });

    const lifetime = (invite.expiresAt?.getTime() ?? 0) - before;
    expect(lifetime).toBeGreaterThan(expectedMs - 60_000);
    expect(lifetime).toBeLessThan(expectedMs + 60_000);
  });

  it("can create an invite that never expires", async () => {
    const { organization, managerId } = await simpleOrganization();

    const invite = await createOrganizationInvite(managerId, organization.id, {
      resourceRoleId: await roleId("Viewer"),
      expiresIn: "never",
    });

    expect(invite.expiresAt).toBeNull();
  });

  it("only offers roles that suit the kind of organization", async () => {
    const standard = await simpleOrganization("standard");
    const educational = await simpleOrganization("educational");

    const educatorInStandard = await errorStatus(
      createOrganizationInvite(standard.managerId, standard.organization.id, {
        resourceRoleId: await roleId("Educator"),
      }),
    );
    const studentInStandard = await errorStatus(
      createOrganizationInvite(standard.managerId, standard.organization.id, {
        resourceRoleId: await roleId("Student"),
      }),
    );
    const managerInEducational = await errorStatus(
      createOrganizationInvite(educational.managerId, educational.organization.id, {
        resourceRoleId: await roleId("Manager"),
      }),
    );
    const educatorInEducational = await createOrganizationInvite(
      educational.managerId,
      educational.organization.id,
      { resourceRoleId: await roleId("Educator") },
    );

    expect([educatorInStandard, studentInStandard, managerInEducational]).toEqual([400, 400, 400]);
    expect(educatorInEducational.token).toBeTruthy();
  });

  it("refuses callers who can't manage members, and outsiders", async () => {
    const { organization, memberUserId } = await simpleOrganization();
    const other = await simpleOrganization();
    const input = { resourceRoleId: await roleId("Viewer") };

    const asMember = await errorStatus(
      createOrganizationInvite(memberUserId, organization.id, input),
    );
    const asOutsider = await errorStatus(
      createOrganizationInvite(other.managerId, organization.id, input),
    );

    expect([asMember, asOutsider]).toEqual([403, 404]);
  });
});

describe("listOrganizationInvites", () => {
  it("lets a manager see the invites, including revoked ones, and nobody else", async () => {
    const { organization, managerId, memberUserId } = await simpleOrganization();
    const input = { resourceRoleId: await roleId("Viewer") };
    const first = await createOrganizationInvite(managerId, organization.id, input);
    const second = await createOrganizationInvite(managerId, organization.id, input);
    await revokeOrganizationInvite(managerId, first.id);

    const listed = await listOrganizationInvites(managerId, organization.id, { limit: 10 });
    const asMember = await errorStatus(
      listOrganizationInvites(memberUserId, organization.id, { limit: 10 }),
    );

    expect(listed.items.map((i) => i.id)).toEqual([second.id, first.id]);
    expect(listed.items[1]?.revokedAt).toBeInstanceOf(Date);
    expect(asMember).toBe(403);
  });
});

describe("revokeOrganizationInvite", () => {
  it("revokes an invite", async () => {
    const { organization, managerId } = await simpleOrganization();
    const invite = await createOrganizationInvite(managerId, organization.id, {
      resourceRoleId: await roleId("Viewer"),
    });

    const revoked = await revokeOrganizationInvite(managerId, invite.id);

    expect(revoked.revokedAt).toBeInstanceOf(Date);
  });

  it("refuses callers who can't manage members, outsiders, and unknown invites", async () => {
    const { organization, managerId, memberUserId } = await simpleOrganization();
    const other = await simpleOrganization();
    const invite = await createOrganizationInvite(managerId, organization.id, {
      resourceRoleId: await roleId("Viewer"),
    });

    const asMember = await errorStatus(revokeOrganizationInvite(memberUserId, invite.id));
    const asOutsider = await errorStatus(revokeOrganizationInvite(other.managerId, invite.id));
    const unknown = await errorStatus(
      revokeOrganizationInvite(managerId, "00000000-0000-4000-8000-000000000000"),
    );

    expect([asMember, asOutsider, unknown]).toEqual([403, 404, 404]);
  });
});

describe("what an outsider can learn about invites", () => {
  it("is the same whether an invite exists in another organization or not at all", async () => {
    const { organization, managerId } = await simpleOrganization();
    const other = await simpleOrganization();
    const invite = await createOrganizationInvite(managerId, organization.id, {
      resourceRoleId: await roleId("Viewer"),
    });

    const existsElsewhere = await errorMessage(
      revokeOrganizationInvite(other.managerId, invite.id),
    );
    const doesNotExist = await errorMessage(
      revokeOrganizationInvite(other.managerId, "00000000-0000-4000-8000-000000000000"),
    );

    expect(existsElsewhere).toBeDefined();
    expect(existsElsewhere).toBe(doesNotExist);
  });
});

describe("a caller who loses the capability while waiting for the organization lock", () => {
  it("is refused instead of creating an invite", async () => {
    const { organization } = await simpleOrganization();
    const secondManagerId = await fixtures.user("Priya", "Nair");
    const secondManager = await fixtures.member(organization.id, secondManagerId, "Manager");
    const member = await roleId("Viewer");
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
      createOrganizationInvite(secondManagerId, organization.id, { resourceRoleId: member }),
    );
    await new Promise((resolve) => setTimeout(resolve, 300));
    releaseHolder();
    await holder;

    expect(await waiting).toBe(403);
  });
});
