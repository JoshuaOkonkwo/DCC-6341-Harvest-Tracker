import { and, desc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import {
  capability,
  garden,
  gardenBed,
  gardenPermission,
  gardenRoleOverride,
  organization,
  organizationMembership,
  planting,
  roleCapability,
} from "../db/schema/index.js";
import type { Executor } from "./executor.js";
import { afterCursor, createdAtText, toPage, type PageCursor } from "./keysetPage.js";

// The role a member acts as on a garden, most specific first: their own override for it, then the
// default for their role on it, then their role across the organization. Either override's role
// can be null, for no access. Used in queries that join all three tables.
const heldRoleId = sql<string | null>`case
  when ${gardenPermission.gardenId} is not null then ${gardenPermission.resourceRoleId}
  when ${gardenRoleOverride.gardenId} is not null then ${gardenRoleOverride.accessRoleId}
  else ${organizationMembership.resourceRoleId}
end`;

export type NewGarden = {
  name: string;
  description?: string;
  ownerUserId?: string;
  organizationId?: string;
  isPublic?: boolean;
  color?: string;
  createdByUserId: string;
};

export async function insertGarden(executor: Executor, input: NewGarden) {
  const [created] = await executor.insert(garden).values(input).returning();
  if (!created) throw new Error("Failed to create garden");
  return created;
}

export async function findGarden(executor: Executor, gardenId: string) {
  const [found] = await executor.select().from(garden).where(eq(garden.id, gardenId));
  return found;
}

// The garden's beds, and everything under them, go with it (ON DELETE CASCADE). Returns whether a
// garden was deleted.
export async function removeGarden(executor: Executor, gardenId: string) {
  const removed = await executor
    .delete(garden)
    .where(eq(garden.id, gardenId))
    .returning({ id: garden.id });
  return removed.length > 0;
}

export type GardenChanges = {
  name?: string;
  description?: string | null;
  isPublic?: boolean;
  color?: string | null;
};

export async function patchGarden(executor: Executor, gardenId: string, changes: GardenChanges) {
  const [updated] = await executor
    .update(garden)
    .set(changes)
    .where(eq(garden.id, gardenId))
    .returning();
  return updated;
}

// What an active member of the garden's organization holds on it: the role they act as there (null
// for no access), their role across the organization, and whether they own the organization.
// Undefined for anyone else. See the authorization rule in docs/data-model.md.
export async function findAccessOnGarden(
  executor: Executor,
  target: { id: string; organizationId: string },
  userId: string,
) {
  const [found] = await executor
    .select({
      roleId: heldRoleId,
      membershipRoleId: organizationMembership.resourceRoleId,
      isOrganizationOwner: sql<boolean>`${organization.ownerUserId} = ${userId}`,
    })
    .from(organizationMembership)
    .innerJoin(organization, eq(organization.id, organizationMembership.organizationId))
    .leftJoin(
      gardenPermission,
      and(
        eq(gardenPermission.organizationMembershipId, organizationMembership.id),
        eq(gardenPermission.gardenId, target.id),
      ),
    )
    .leftJoin(
      gardenRoleOverride,
      and(
        eq(gardenRoleOverride.gardenId, target.id),
        eq(gardenRoleOverride.resourceRoleId, organizationMembership.resourceRoleId),
      ),
    )
    .where(
      and(
        eq(organizationMembership.organizationId, target.organizationId),
        eq(organizationMembership.userId, userId),
        eq(organizationMembership.status, "active"),
      ),
    );
  return found;
}

// For queries over gardens that also need what a user holds on each: left-join organization,
// organizationMembership, gardenPermission, and gardenRoleOverride, in that order.
function isActiveMembershipOf(userId: string) {
  return and(
    eq(organizationMembership.organizationId, garden.organizationId),
    eq(organizationMembership.userId, userId),
    eq(organizationMembership.status, "active"),
  );
}

const isOverrideOfMembership = and(
  eq(gardenPermission.gardenId, garden.id),
  eq(gardenPermission.organizationMembershipId, organizationMembership.id),
);

const isOverrideOfRole = and(
  eq(gardenRoleOverride.gardenId, garden.id),
  eq(gardenRoleOverride.resourceRoleId, organizationMembership.resourceRoleId),
);

// Whether a user can see a garden in a list: they own it (a personal garden) or its organization, or
// they are an active member whose role on it has the view capability. Other people's public gardens
// aren't included: they are reached by link, never listed. For queries with the joins above.
function canView(executor: Executor, userId: string) {
  const rolesThatCanView = executor
    .select({ id: roleCapability.resourceRoleId })
    .from(roleCapability)
    .innerJoin(capability, eq(capability.id, roleCapability.capabilityId))
    .where(eq(capability.key, "view"));
  return or(
    eq(garden.ownerUserId, userId),
    and(isNotNull(organizationMembership.id), eq(organization.ownerUserId, userId)),
    and(isNotNull(organizationMembership.id), inArray(heldRoleId, rolesThatCanView)),
  );
}

// The ids of every garden the user can see in a list, as a subquery for `inArray`: their own, and
// organization gardens their access lets them view (see canView). Other people's public gardens
// aren't included.
export function visibleGardenIds(executor: Executor, userId: string) {
  return executor
    .select({ id: garden.id })
    .from(garden)
    .leftJoin(organization, eq(organization.id, garden.organizationId))
    .leftJoin(organizationMembership, isActiveMembershipOf(userId))
    .leftJoin(gardenPermission, isOverrideOfMembership)
    .leftJoin(gardenRoleOverride, isOverrideOfRole)
    .where(canView(executor, userId));
}

// The ids of the gardens with this owner (an organization, or a person) that the user can see.
export async function findVisibleGardenIdsOfOwner(
  executor: Executor,
  userId: string,
  owner: { organizationId: string | null; ownerUserId: string | null },
) {
  const ownedBy = owner.organizationId
    ? eq(garden.organizationId, owner.organizationId)
    : owner.ownerUserId
      ? eq(garden.ownerUserId, owner.ownerUserId)
      : undefined;
  if (!ownedBy) return [];
  const rows = await executor
    .select({ id: garden.id })
    .from(garden)
    .leftJoin(organization, eq(organization.id, garden.organizationId))
    .leftJoin(organizationMembership, isActiveMembershipOf(userId))
    .leftJoin(gardenPermission, isOverrideOfMembership)
    .leftJoin(gardenRoleOverride, isOverrideOfRole)
    .where(and(ownedBy, canView(executor, userId)));
  return rows.map((row) => row.id);
}

// Every garden of the organizations the user is an active member of, with the role they act as on
// each (null for no access) and whether they own its organization. What that role lets them do is
// the caller's to work out, from the role's capabilities.
export async function listOrganizationGardenRoles(executor: Executor, userId: string) {
  return executor
    .select({
      gardenId: garden.id,
      organizationId: organizationMembership.organizationId,
      roleId: heldRoleId,
      isOrganizationOwner: sql<boolean>`${organization.ownerUserId} = ${userId}`,
    })
    .from(garden)
    .innerJoin(organization, eq(organization.id, garden.organizationId))
    .innerJoin(organizationMembership, isActiveMembershipOf(userId))
    .leftJoin(gardenPermission, isOverrideOfMembership)
    .leftJoin(gardenRoleOverride, isOverrideOfRole);
}

// The gardens a user can see: their own personal gardens, and organization gardens where their role
// (or their override for that garden) has the view capability. Newest first. For an organization
// garden, roleId is the role the user holds on it; for a personal garden it is null. Given an
// organizationId, only that organization's gardens are listed, under the same rule. Each comes with
// its organization's name (null for a personal garden), and how many beds and unfinished plantings it
// has.
export async function listGardensVisibleTo(
  executor: Executor,
  userId: string,
  options: { limit: number; after?: PageCursor; organizationId?: string },
) {
  const rows = await executor
    .select({
      id: garden.id,
      name: garden.name,
      description: garden.description,
      ownerUserId: garden.ownerUserId,
      organizationId: garden.organizationId,
      isPublic: garden.isPublic,
      color: garden.color,
      organizationName: organization.name,
      bedCount: sql<number>`(
        select count(*)::int from ${gardenBed} b where b.garden_id = ${garden.id}
      )`,
      currentPlantingCount: sql<number>`(
        select count(*)::int from ${planting} p
        join ${gardenBed} b on b.id = p.garden_bed_id
        where b.garden_id = ${garden.id} and p.status <> 'completed'
      )`,
      createdByUserId: garden.createdByUserId,
      createdAt: garden.createdAt,
      updatedAt: garden.updatedAt,
      roleId: heldRoleId,
      isOrganizationOwner: sql<boolean>`coalesce(${organization.ownerUserId} = ${userId}, false)`,
      createdAtExact: createdAtText(garden.createdAt),
    })
    .from(garden)
    .leftJoin(organization, eq(organization.id, garden.organizationId))
    .leftJoin(organizationMembership, isActiveMembershipOf(userId))
    .leftJoin(gardenPermission, isOverrideOfMembership)
    .leftJoin(gardenRoleOverride, isOverrideOfRole)
    .where(
      and(
        canView(executor, userId),
        options.organizationId ? eq(garden.organizationId, options.organizationId) : undefined,
        afterCursor({ createdAt: garden.createdAt, id: garden.id }, options.after, "desc"),
      ),
    )
    .orderBy(desc(garden.createdAt), desc(garden.id))
    .limit(options.limit + 1);

  return toPage(rows, options.limit, (row) => row.id);
}

// The ids of a user's personal gardens.
export async function listPersonalGardenIds(executor: Executor, userId: string) {
  const rows = await executor
    .select({ id: garden.id })
    .from(garden)
    .where(eq(garden.ownerUserId, userId));
  return rows.map((row) => row.id);
}
