import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import {
  countInviteUse,
  createInvite,
  listInvites,
  revokeInvite,
} from "../../src/repositories/organizationInviteRepository.js";
import { findBuiltInRole } from "../../src/repositories/resourceRoleRepository.js";
import { createFixtures } from "./support/fixtures.js";

const fixtures = createFixtures();
afterEach(() => fixtures.cleanup());

async function setup() {
  const managerId = await fixtures.user();
  const { organization } = await fixtures.organizationWithManager(managerId);
  const role = await findBuiltInRole(db, "Viewer");
  if (!role) throw new Error("Built-in role Member is missing");
  return { managerId, organization, role };
}

describe("createInvite", () => {
  it("creates an unused invite with a typeable code, the chosen role, expiry and max uses", async () => {
    const { managerId, organization, role } = await setup();
    const expiresAt = new Date("2030-01-01T00:00:00.000Z");

    const invite = await createInvite(db, {
      organizationId: organization.id,
      resourceRoleId: role.id,
      expiresAt,
      maxUses: 5,
      createdByUserId: managerId,
    });
    const other = await createInvite(db, {
      organizationId: organization.id,
      resourceRoleId: role.id,
      createdByUserId: managerId,
    });

    // 10 characters, with no 0, O, 1, or I that are easy to mix up when typing a code.
    expect(invite.token).toMatch(/^[A-HJ-NP-Z2-9]{10}$/);
    expect(invite).toMatchObject({
      organizationId: organization.id,
      resourceRoleId: role.id,
      expiresAt,
      maxUses: 5,
      useCount: 0,
      revokedAt: null,
      createdByUserId: managerId,
    });
    expect(other.expiresAt).toBeNull();
    expect(other.maxUses).toBeNull();
    expect(other.token).not.toBe(invite.token);
  });

  it("tries another code when the first one is already taken", async () => {
    const { managerId, organization, role } = await setup();
    const input = {
      organizationId: organization.id,
      resourceRoleId: role.id,
      createdByUserId: managerId,
    };
    const codes = ["AAAAAAAAAA", "AAAAAAAAAA", "BBBBBBBBBB"];
    const generateToken = () => codes.shift() ?? "ZZZZZZZZZZ";

    const first = await createInvite(db, input, { generateToken });
    const second = await createInvite(db, input, { generateToken });

    expect([first.token, second.token]).toEqual(["AAAAAAAAAA", "BBBBBBBBBB"]);
  });
});

describe("listInvites", () => {
  it("lists an organization's invites newest first, in pages, with revoked ones when asked", async () => {
    const { managerId, organization, role } = await setup();
    const { organization: otherOrganization } = await fixtures.organizationWithManager(
      await fixtures.user("Sam", "Chen"),
    );
    const input = {
      organizationId: organization.id,
      resourceRoleId: role.id,
      createdByUserId: managerId,
    };
    const oldest = await createInvite(db, input);
    const middle = await createInvite(db, input);
    const newest = await createInvite(db, input);
    await createInvite(db, { ...input, organizationId: otherOrganization.id });
    await revokeInvite(db, { organizationId: organization.id, classroomId: null }, middle.id);

    const firstPage = await listInvites(db, organization.id, { limit: 2, all: true });
    const secondPage = await listInvites(db, organization.id, {
      limit: 2,
      after: firstPage.next ?? undefined,
      all: true,
    });

    expect(firstPage.items.map((i) => i.id)).toEqual([newest.id, middle.id]);
    expect(firstPage.items[1]?.revokedAt).toBeInstanceOf(Date);
    expect(firstPage.items[0]?.roleName).toBe("Viewer");
    expect(firstPage.next).not.toBeNull();
    expect(secondPage.items.map((i) => i.id)).toEqual([oldest.id]);
    expect(secondPage.next).toBeNull();
  });

  it("leaves out revoked, expired, and used-up invites unless asked", async () => {
    const { managerId, organization, role } = await setup();
    const input = {
      organizationId: organization.id,
      resourceRoleId: role.id,
      createdByUserId: managerId,
    };
    const working = await createInvite(db, input);
    const partlyUsed = await createInvite(db, { ...input, maxUses: 2 });
    await countInviteUse(db, partlyUsed.id);
    const revoked = await createInvite(db, input);
    await revokeInvite(db, { organizationId: organization.id, classroomId: null }, revoked.id);
    const expired = await createInvite(db, { ...input, expiresAt: new Date(Date.now() - 1000) });
    const usedUp = await createInvite(db, { ...input, maxUses: 1 });
    await countInviteUse(db, usedUp.id);

    const shown = await listInvites(db, organization.id, { limit: 20 });
    const all = await listInvites(db, organization.id, { limit: 20, all: true });

    expect(shown.items.map((i) => i.id)).toEqual([partlyUsed.id, working.id]);
    expect(all.items.map((i) => i.id).sort()).toEqual(
      [working.id, partlyUsed.id, revoked.id, expired.id, usedUp.id].sort(),
    );
  });
});

describe("revokeInvite", () => {
  it("marks an invite revoked once, and ignores invites from another organization", async () => {
    const { managerId, organization, role } = await setup();
    const { organization: otherOrganization } = await fixtures.organizationWithManager(
      await fixtures.user("Sam", "Chen"),
    );
    const invite = await createInvite(db, {
      organizationId: organization.id,
      resourceRoleId: role.id,
      createdByUserId: managerId,
    });

    const wrongOrganization = await revokeInvite(
      db,
      { organizationId: otherOrganization.id, classroomId: null },
      invite.id,
    );
    const revoked = await revokeInvite(
      db,
      { organizationId: organization.id, classroomId: null },
      invite.id,
    );
    const revokedAgain = await revokeInvite(
      db,
      { organizationId: organization.id, classroomId: null },
      invite.id,
    );

    expect(wrongOrganization).toBeUndefined();
    expect(revoked?.revokedAt).toBeInstanceOf(Date);
    expect(revokedAgain?.revokedAt).toEqual(revoked?.revokedAt);
  });
});
