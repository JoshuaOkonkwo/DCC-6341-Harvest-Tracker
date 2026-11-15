import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { db } from "../../../src/db/index.js";
import {
  garden,
  gardenRoleOverride,
  organization,
  organizationMembership,
} from "../../../src/db/schema/index.js";
import { supabaseAdmin } from "../../../src/lib/supabase.js";
import { createOrganizationWithManager } from "../../../src/repositories/organizationRepository.js";
import { findBuiltInRole } from "../../../src/repositories/resourceRoleRepository.js";

type MembershipStatus = "invited" | "active" | "removed";

// Creates users, organizations, memberships, and gardens for a database test, and removes them
// afterwards. Call cleanup() from afterEach.
export function createFixtures() {
  const userIds: string[] = [];
  const organizationIds: string[] = [];
  const gardenIds: string[] = [];

  // The handle_new_user trigger (drizzle/0002) creates the profile when Auth creates the user.
  async function user(firstName = "Maya", lastName = "Lopez") {
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email: `fixture-${randomUUID()}@example.com`,
      password: "Password1",
      email_confirm: true,
      user_metadata: { first_name: firstName, last_name: lastName },
    });
    if (error || !data.user) throw error ?? new Error("Failed to create test user");
    userIds.push(data.user.id);
    return data.user.id;
  }

  // The creator becomes an active Manager.
  async function organizationWithManager(
    creatorId: string,
    options: { organizationType?: "standard" | "educational"; memberLimit?: number } = {},
  ) {
    const created = await createOrganizationWithManager(creatorId, {
      name: `Garden Club ${randomUUID()}`,
      organizationType: options.organizationType ?? "standard",
      memberLimit: options.memberLimit,
    });
    organizationIds.push(created.id);
    const [membership] = await db.query.organizationMembership.findMany({
      where: (m, { eq, and }) => and(eq(m.organizationId, created.id), eq(m.userId, creatorId)),
    });
    if (!membership) throw new Error("Creator membership is missing");
    return { organization: created, managerMembership: membership };
  }

  async function member(
    organizationId: string,
    userId: string,
    roleName = "Viewer",
    status: MembershipStatus = "active",
  ) {
    const role = await findBuiltInRole(db, roleName);
    if (!role) throw new Error(`Built-in role ${roleName} is missing`);
    const [membership] = await db
      .insert(organizationMembership)
      .values({
        organizationId,
        userId,
        resourceRoleId: role.id,
        status,
        joinedAt: status === "active" ? new Date() : null,
      })
      .returning();
    if (!membership) throw new Error("Failed to create test membership");
    return membership;
  }

  async function organizationGarden(organizationId: string, createdByUserId: string) {
    const [created] = await db
      .insert(garden)
      .values({ organizationId, name: "School garden", createdByUserId })
      .returning();
    if (!created) throw new Error("Failed to create test garden");
    gardenIds.push(created.id);
    return created;
  }

  // Takes a garden away from everyone holding a role, through a "no access" role override. Tests use
  // it for a member who can't see a garden.
  async function hideGardenFromRole(gardenId: string, roleName: string) {
    const role = await findBuiltInRole(db, roleName);
    if (!role) throw new Error(`Built-in role ${roleName} is missing`);
    await db
      .insert(gardenRoleOverride)
      .values({ gardenId, resourceRoleId: role.id, accessRoleId: null });
  }

  // For gardens a test creates through a service instead of through these helpers.
  function trackGarden(gardenId: string) {
    gardenIds.push(gardenId);
  }

  // Gardens first (this cascades to their beds and overrides), then organizations (this cascades to
  // memberships and invites), then users, because a profile can't be deleted while it is referenced.
  async function cleanup() {
    const gardens = gardenIds.splice(0);
    if (gardens.length > 0) await db.delete(garden).where(inArray(garden.id, gardens));
    const organizations = organizationIds.splice(0);
    if (organizations.length > 0) {
      await db.delete(organization).where(inArray(organization.id, organizations));
    }
    for (const id of userIds.splice(0)) await supabaseAdmin.auth.admin.deleteUser(id);
  }

  return {
    user,
    organizationWithManager,
    member,
    organizationGarden,
    hideGardenFromRole,
    trackGarden,
    cleanup,
  };
}
