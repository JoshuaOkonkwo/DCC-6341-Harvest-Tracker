import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { organization, organizationMembership, resourceRole } from "../../src/db/schema/index.js";
import { supabaseAdmin } from "../../src/lib/supabase.js";
import { createOrganizationWithManager } from "../../src/repositories/organizationRepository.js";
import { updateMemberLimit } from "../../src/services/organizationService.js";

const createdUserIds: string[] = [];
const createdOrganizationIds: string[] = [];

async function createUser() {
  const { data, error } = await supabaseAdmin.auth.admin.createUser({
    email: `limit-${randomUUID()}@example.com`,
    password: "Password1",
    email_confirm: true,
    user_metadata: { first_name: "Maya", last_name: "Lopez" },
  });
  if (error || !data.user) throw error ?? new Error("Failed to create test user");
  createdUserIds.push(data.user.id);
  return data.user.id;
}

async function createOrganization(memberLimit?: number) {
  const managerId = await createUser();
  const org = await createOrganizationWithManager(managerId, {
    name: `Limit Test ${randomUUID()}`,
    organizationType: "standard",
    memberLimit,
  });
  createdOrganizationIds.push(org.id);
  return { managerId, org };
}

// Adds a non-manager member through a role that belongs to this organization.
async function addMember(organizationId: string, userId: string, status: "active" | "invited") {
  const [role] = await db
    .insert(resourceRole)
    .values({ organizationId, name: "Test member", isMembershipRole: true })
    .returning();
  await db.insert(organizationMembership).values({
    organizationId,
    userId,
    resourceRoleId: role!.id,
    status,
    joinedAt: status === "active" ? new Date() : null,
  });
}

async function currentLimit(organizationId: string) {
  const [row] = await db.select().from(organization).where(eq(organization.id, organizationId));
  return row?.memberLimit;
}

afterEach(async () => {
  // Memberships first: a role can't be deleted while a membership still uses it.
  const orgIds = createdOrganizationIds.splice(0);
  if (orgIds.length > 0) {
    await db
      .delete(organizationMembership)
      .where(inArray(organizationMembership.organizationId, orgIds));
    await db.delete(organization).where(inArray(organization.id, orgIds));
  }
  for (const id of createdUserIds.splice(0)) {
    await supabaseAdmin.auth.admin.deleteUser(id);
  }
});

describe("updateMemberLimit", () => {
  it("lets a manager raise the limit", async () => {
    const { managerId, org } = await createOrganization(5);

    const updated = await updateMemberLimit(managerId, org.id, 10);

    expect(updated.memberLimit).toBe(10);
  });

  it("lets a manager remove the limit with null", async () => {
    const { managerId, org } = await createOrganization(5);

    const updated = await updateMemberLimit(managerId, org.id, null);

    expect(updated.memberLimit).toBeNull();
  });

  it("lets a manager set a limit on an organization that had none", async () => {
    const { managerId, org } = await createOrganization();

    const updated = await updateMemberLimit(managerId, org.id, 3);

    expect(updated.memberLimit).toBe(3);
  });

  it("rejects a limit below the current and invited members, but allows an equal one", async () => {
    const { managerId, org } = await createOrganization(5);
    await addMember(org.id, await createUser(), "invited"); // manager + 1 invited = 2

    await expect(updateMemberLimit(managerId, org.id, 1)).rejects.toMatchObject({ status: 409 });
    expect(await currentLimit(org.id)).toBe(5);

    const updated = await updateMemberLimit(managerId, org.id, 2);
    expect(updated.memberLimit).toBe(2);
  });

  it("rejects an active member who isn't a manager", async () => {
    const { org } = await createOrganization(5);
    const memberId = await createUser();
    await addMember(org.id, memberId, "active");

    await expect(updateMemberLimit(memberId, org.id, 10)).rejects.toMatchObject({ status: 403 });
    expect(await currentLimit(org.id)).toBe(5);
  });

  it("answers 404 to someone outside the organization and for unknown organizations", async () => {
    const { org } = await createOrganization(5);
    const strangerId = await createUser();

    await expect(updateMemberLimit(strangerId, org.id, 10)).rejects.toMatchObject({ status: 404 });
    await expect(updateMemberLimit(strangerId, randomUUID(), 10)).rejects.toMatchObject({
      status: 404,
    });
    expect(await currentLimit(org.id)).toBe(5);
  });
});
