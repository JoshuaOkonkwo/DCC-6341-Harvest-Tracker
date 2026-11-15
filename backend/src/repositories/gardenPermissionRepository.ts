import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import {
  garden,
  gardenPermission,
  gardenRoleOverride,
  organizationMembership,
  profile,
  resourceRole,
} from "../db/schema/index.js";
import type { Executor } from "./executor.js";

type GardenPermissionInput = {
  organizationMembershipId: string;
  gardenId: string;
  // null takes the garden away from them.
  resourceRoleId: string | null;
};

// A new role replaces the old one. Nothing is written, and false is returned, unless the membership
// and the garden both belong to the organization and the role, when there is one, is built-in or
// the organization's own. That also rules out personal gardens, which never have permission rows.
export async function setGardenPermission(
  executor: Executor,
  organizationId: string,
  input: GardenPermissionInput,
) {
  const [allowed] = await executor
    .select({ membershipId: organizationMembership.id })
    .from(organizationMembership)
    .innerJoin(
      garden,
      and(eq(garden.id, input.gardenId), eq(garden.organizationId, organizationId)),
    )
    .where(
      and(
        eq(organizationMembership.id, input.organizationMembershipId),
        eq(organizationMembership.organizationId, organizationId),
      ),
    );
  if (!allowed) return false;
  if (input.resourceRoleId) {
    const [role] = await executor
      .select({ id: resourceRole.id })
      .from(resourceRole)
      .where(
        and(
          eq(resourceRole.id, input.resourceRoleId),
          or(isNull(resourceRole.organizationId), eq(resourceRole.organizationId, organizationId)),
        ),
      );
    if (!role) return false;
  }

  await executor
    .insert(gardenPermission)
    .values(input)
    .onConflictDoUpdate({
      target: [gardenPermission.organizationMembershipId, gardenPermission.gardenId],
      set: { resourceRoleId: input.resourceRoleId, createdAt: sql`now()` },
    });
  return true;
}

export async function listGardenPermissions(
  executor: Executor,
  organizationId: string,
  gardenId: string,
) {
  return executor
    .select({
      membershipId: gardenPermission.organizationMembershipId,
      userId: organizationMembership.userId,
      firstName: profile.firstName,
      lastName: profile.lastName,
      roleId: resourceRole.id,
      roleName: resourceRole.name,
      createdAt: gardenPermission.createdAt,
    })
    .from(gardenPermission)
    .innerJoin(garden, eq(garden.id, gardenPermission.gardenId))
    .innerJoin(
      organizationMembership,
      eq(organizationMembership.id, gardenPermission.organizationMembershipId),
    )
    .innerJoin(profile, eq(profile.id, organizationMembership.userId))
    .leftJoin(resourceRole, eq(resourceRole.id, gardenPermission.resourceRoleId))
    .where(and(eq(gardenPermission.gardenId, gardenId), eq(garden.organizationId, organizationId)));
}

// Returns whether there was an override to remove.
export async function removeGardenPermission(
  executor: Executor,
  organizationId: string,
  organizationMembershipId: string,
  gardenId: string,
) {
  const removed = await executor
    .delete(gardenPermission)
    .where(
      and(
        eq(gardenPermission.organizationMembershipId, organizationMembershipId),
        eq(gardenPermission.gardenId, gardenId),
        inArray(
          gardenPermission.organizationMembershipId,
          executor
            .select({ id: organizationMembership.id })
            .from(organizationMembership)
            .where(eq(organizationMembership.organizationId, organizationId)),
        ),
      ),
    )
    .returning({ gardenId: gardenPermission.gardenId });
  return removed.length > 0;
}

// Used when a member is removed, so a later re-join starts from the plain organization role.
export async function deleteGardenPermissionsForMembership(
  executor: Executor,
  organizationMembershipId: string,
) {
  await executor
    .delete(gardenPermission)
    .where(eq(gardenPermission.organizationMembershipId, organizationMembershipId));
}

// The organization that owns the garden. null for a personal garden, undefined if there is no such
// garden.
export async function findGardenOrganizationId(executor: Executor, gardenId: string) {
  const [row] = await executor
    .select({ organizationId: garden.organizationId })
    .from(garden)
    .where(eq(garden.id, gardenId));
  return row?.organizationId;
}

// The role overrides on a garden: what everyone holding a role acts as there. accessRoleId is null
// for no access.
export async function listGardenRoleOverrides(executor: Executor, gardenId: string) {
  return executor
    .select({
      roleId: gardenRoleOverride.resourceRoleId,
      accessRoleId: gardenRoleOverride.accessRoleId,
      accessRoleName: resourceRole.name,
    })
    .from(gardenRoleOverride)
    .leftJoin(resourceRole, eq(resourceRole.id, gardenRoleOverride.accessRoleId))
    .where(eq(gardenRoleOverride.gardenId, gardenId));
}

export async function setGardenRoleOverride(
  executor: Executor,
  input: { gardenId: string; resourceRoleId: string; accessRoleId: string | null },
) {
  await executor
    .insert(gardenRoleOverride)
    .values(input)
    .onConflictDoUpdate({
      target: [gardenRoleOverride.gardenId, gardenRoleOverride.resourceRoleId],
      set: { accessRoleId: input.accessRoleId, createdAt: sql`now()` },
    });
}

// Returns whether there was an override to remove.
export async function removeGardenRoleOverride(
  executor: Executor,
  gardenId: string,
  resourceRoleId: string,
) {
  const removed = await executor
    .delete(gardenRoleOverride)
    .where(
      and(
        eq(gardenRoleOverride.gardenId, gardenId),
        eq(gardenRoleOverride.resourceRoleId, resourceRoleId),
      ),
    )
    .returning({ gardenId: gardenRoleOverride.gardenId });
  return removed.length > 0;
}
