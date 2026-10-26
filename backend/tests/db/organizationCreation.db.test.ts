import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { organization, organizationMembership, resourceRole } from "../../src/db/schema/index.js";
import { supabaseAdmin } from "../../src/lib/supabase.js";
import { createOrganizationWithManager } from "../../src/repositories/organizationRepository.js";

const createdUserIds: string[] = [];
const createdOrganizationIds: string[] = [];

// The handle_new_user trigger (drizzle/0002) creates the profile when Auth creates the user.
async function createUser() {
  const { data, error } = await supabaseAdmin.auth.admin.createUser({
    email: `org-${randomUUID()}@example.com`,
    password: "Password1",
    email_confirm: true,
    user_metadata: { first_name: "Maya", last_name: "Lopez" },
  });
  if (error || !data.user) throw error ?? new Error("Failed to create test user");
  createdUserIds.push(data.user.id);
  return data.user.id;
}

async function organizationsNamed(name: string) {
  return db.select().from(organization).where(eq(organization.name, name));
}

afterEach(async () => {
  // Organizations first (this cascades to their memberships), because the profile
  // can't be deleted while an organization or membership still references it.
  const orgIds = createdOrganizationIds.splice(0);
  if (orgIds.length > 0) {
    await db.delete(organization).where(inArray(organization.id, orgIds));
  }
  for (const id of createdUserIds.splice(0)) {
    await supabaseAdmin.auth.admin.deleteUser(id);
  }
});

describe("createOrganizationWithManager", () => {
  it("creates the organization and an active Manager membership for the creator", async () => {
    const userId = await createUser();
    const name = `Garden Club ${randomUUID()}`;

    const org = await createOrganizationWithManager(userId, {
      name,
      organizationType: "standard",
    });
    createdOrganizationIds.push(org.id);

    expect(org).toMatchObject({
      name,
      organizationType: "standard",
      isPublic: false,
      createdByUserId: userId,
    });

    const members = await db
      .select({
        userId: organizationMembership.userId,
        status: organizationMembership.status,
        joinedAt: organizationMembership.joinedAt,
        roleName: resourceRole.name,
        roleOrganizationId: resourceRole.organizationId,
      })
      .from(organizationMembership)
      .innerJoin(resourceRole, eq(organizationMembership.resourceRoleId, resourceRole.id))
      .where(eq(organizationMembership.organizationId, org.id));

    expect(members).toHaveLength(1);
    expect(members[0]).toMatchObject({
      userId,
      status: "active",
      roleName: "Manager",
      roleOrganizationId: null, // the built-in role, not a per-organization copy
    });
    expect(members[0]?.joinedAt).toBeInstanceOf(Date);
  });

  it("stores every parameter the creator chooses", async () => {
    const userId = await createUser();
    const name = `Full ${randomUUID()}`;

    const org = await createOrganizationWithManager(userId, {
      name,
      organizationType: "educational",
      description: "A school garden club",
      isPublic: true,
      memberLimit: 30,
    });
    createdOrganizationIds.push(org.id);

    expect(org).toMatchObject({
      name,
      organizationType: "educational",
      description: "A school garden club",
      isPublic: true,
      memberLimit: 30,
    });
  });

  it("creates nothing when the creator has no profile", async () => {
    const name = `Orphan ${randomUUID()}`;

    await expect(
      createOrganizationWithManager(randomUUID(), { name, organizationType: "standard" }),
    ).rejects.toThrow();

    expect(await organizationsNamed(name)).toHaveLength(0);
  });

  it("rejects a member limit below 1", async () => {
    const userId = await createUser();
    const name = `Limited ${randomUUID()}`;

    await expect(
      createOrganizationWithManager(userId, {
        name,
        organizationType: "standard",
        memberLimit: 0,
      }),
    ).rejects.toThrow();

    expect(await organizationsNamed(name)).toHaveLength(0);
  });
});
