import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { organization, organizationMembership, resourceRole } from "../../src/db/schema/index.js";
import { supabaseAdmin } from "../../src/lib/supabase.js";
import {
  createOrganizationWithManager,
  type NewOrganization,
} from "../../src/repositories/organizationRepository.js";
import { updateOrganization } from "../../src/services/organizationService.js";

const createdUserIds: string[] = [];
const createdOrganizationIds: string[] = [];

async function createUser() {
  const { data, error } = await supabaseAdmin.auth.admin.createUser({
    email: `update-${randomUUID()}@example.com`,
    password: "Password1",
    email_confirm: true,
    user_metadata: { first_name: "Maya", last_name: "Lopez" },
  });
  if (error || !data.user) throw error ?? new Error("Failed to create test user");
  createdUserIds.push(data.user.id);
  return data.user.id;
}

async function createOrganization(overrides: Partial<NewOrganization> = {}) {
  const managerId = await createUser();
  const org = await createOrganizationWithManager(managerId, {
    name: `Update Test ${randomUUID()}`,
    organizationType: "standard",
    ...overrides,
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

async function currentOrganization(organizationId: string) {
  const [row] = await db.select().from(organization).where(eq(organization.id, organizationId));
  return row!;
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

describe("updateOrganization settings", () => {
  it("lets a manager change the name, description, and visibility", async () => {
    const { managerId, org } = await createOrganization({ description: "Original" });

    const updated = await updateOrganization(managerId, org.id, {
      name: "Renamed Club",
      description: "A new description",
      isPublic: true,
    });

    expect(updated).toMatchObject({
      name: "Renamed Club",
      description: "A new description",
      isPublic: true,
    });
  });

  it("only changes the fields that were sent", async () => {
    const { managerId, org } = await createOrganization({ description: "Original" });

    await updateOrganization(managerId, org.id, { isPublic: true });

    expect(await currentOrganization(org.id)).toMatchObject({
      name: org.name,
      description: "Original",
      isPublic: true,
    });
  });

  it("clears the description with null", async () => {
    const { managerId, org } = await createOrganization({ description: "Original" });

    const updated = await updateOrganization(managerId, org.id, { description: null });

    expect(updated.description).toBeNull();
  });

  it("rejects a non-manager and a stranger without changing anything", async () => {
    const { org } = await createOrganization({ description: "Original" });
    const memberId = await createUser();
    await addMember(org.id, memberId, "active");
    const strangerId = await createUser();

    await expect(
      updateOrganization(memberId, org.id, { description: "Hacked" }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      updateOrganization(strangerId, org.id, { description: "Hacked" }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      updateOrganization(strangerId, randomUUID(), { description: "Hacked" }),
    ).rejects.toMatchObject({ status: 404 });

    expect((await currentOrganization(org.id)).description).toBe("Original");
  });
});

describe("updateOrganization member limit", () => {
  it("lets a manager raise the limit", async () => {
    const { managerId, org } = await createOrganization({ memberLimit: 5 });

    const updated = await updateOrganization(managerId, org.id, { memberLimit: 10 });

    expect(updated.memberLimit).toBe(10);
  });

  it("lets a manager remove the limit with null", async () => {
    const { managerId, org } = await createOrganization({ memberLimit: 5 });

    const updated = await updateOrganization(managerId, org.id, { memberLimit: null });

    expect(updated.memberLimit).toBeNull();
  });

  it("lets a manager set a limit on an organization that had none", async () => {
    const { managerId, org } = await createOrganization();

    const updated = await updateOrganization(managerId, org.id, { memberLimit: 3 });

    expect(updated.memberLimit).toBe(3);
  });

  it("rejects a limit below the current and invited members, but allows an equal one", async () => {
    const { managerId, org } = await createOrganization({ memberLimit: 5 });
    await addMember(org.id, await createUser(), "invited"); // manager + 1 invited = 2

    await expect(updateOrganization(managerId, org.id, { memberLimit: 1 })).rejects.toMatchObject({
      status: 409,
    });
    expect((await currentOrganization(org.id)).memberLimit).toBe(5);

    const updated = await updateOrganization(managerId, org.id, { memberLimit: 2 });
    expect(updated.memberLimit).toBe(2);
  });

  it("changes nothing when one field in the update is rejected", async () => {
    const { managerId, org } = await createOrganization({ memberLimit: 5 });
    await addMember(org.id, await createUser(), "invited");

    await expect(
      updateOrganization(managerId, org.id, { name: "Should not stick", memberLimit: 1 }),
    ).rejects.toMatchObject({ status: 409 });

    expect(await currentOrganization(org.id)).toMatchObject({
      name: org.name,
      memberLimit: 5,
    });
  });
});

describe("updateOrganization type", () => {
  it("lets a manager upgrade a standard organization to educational", async () => {
    const { managerId, org } = await createOrganization({ organizationType: "standard" });

    const updated = await updateOrganization(managerId, org.id, {
      organizationType: "educational",
    });

    expect(updated.organizationType).toBe("educational");
  });

  it("refuses to turn an educational organization back into a standard one", async () => {
    const { managerId, org } = await createOrganization({ organizationType: "educational" });

    await expect(
      updateOrganization(managerId, org.id, { organizationType: "standard" }),
    ).rejects.toMatchObject({ status: 409 });

    expect((await currentOrganization(org.id)).organizationType).toBe("educational");
  });

  it("accepts re-sending the current type", async () => {
    const { managerId, org } = await createOrganization({ organizationType: "educational" });

    const updated = await updateOrganization(managerId, org.id, {
      organizationType: "educational",
      description: "Same type, new description",
    });

    expect(updated.description).toBe("Same type, new description");
  });
});
