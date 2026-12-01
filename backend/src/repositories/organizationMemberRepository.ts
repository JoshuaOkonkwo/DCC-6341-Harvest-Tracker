import { and, asc, count, eq, inArray, ne, not, sql, type SQLWrapper } from "drizzle-orm";
import {
  capability,
  organization,
  organizationMembership,
  profile,
  resourceRole,
  roleCapability,
} from "../db/schema/index.js";
import type { Executor } from "./executor.js";
import { afterCursor, createdAtText, toPage, type PageCursor } from "./keysetPage.js";

// Removed memberships are kept for history, so they are only listed when asked for with
// status: "removed". Otherwise everyone who isn't removed is listed.
export async function listMembers(
  executor: Executor,
  organizationId: string,
  options: { limit: number; after?: PageCursor; status?: "removed" },
) {
  const { after } = options;
  const rows = await executor
    .select({
      membershipId: organizationMembership.id,
      userId: organizationMembership.userId,
      firstName: profile.firstName,
      lastName: profile.lastName,
      roleId: resourceRole.id,
      roleName: resourceRole.name,
      roleRank: resourceRole.rank,
      status: organizationMembership.status,
      joinedAt: organizationMembership.joinedAt,
      createdAt: organizationMembership.createdAt,
      createdAtExact: createdAtText(organizationMembership.createdAt),
    })
    .from(organizationMembership)
    .innerJoin(profile, eq(profile.id, organizationMembership.userId))
    .innerJoin(resourceRole, eq(resourceRole.id, organizationMembership.resourceRoleId))
    .where(
      and(
        eq(organizationMembership.organizationId, organizationId),
        options.status === "removed"
          ? eq(organizationMembership.status, "removed")
          : ne(organizationMembership.status, "removed"),
        // A deleted account can never come back, so it isn't listed among the removed.
        not(loginDeleted(organizationMembership.userId)),
        afterCursor(
          { createdAt: organizationMembership.createdAt, id: organizationMembership.id },
          after,
          "asc",
        ),
      ),
    )
    .orderBy(asc(organizationMembership.createdAt), asc(organizationMembership.id))
    .limit(options.limit + 1);

  return toPage(rows, options.limit, (row) => row.membershipId);
}

const membershipWithRole = {
  id: organizationMembership.id,
  organizationId: organizationMembership.organizationId,
  userId: organizationMembership.userId,
  status: organizationMembership.status,
  roleId: resourceRole.id,
  roleName: resourceRole.name,
  roleRank: resourceRole.rank,
};

export async function findMembershipByUser(
  executor: Executor,
  organizationId: string,
  userId: string,
) {
  const [membership] = await executor
    .select(membershipWithRole)
    .from(organizationMembership)
    .innerJoin(resourceRole, eq(resourceRole.id, organizationMembership.resourceRoleId))
    .where(
      and(
        eq(organizationMembership.organizationId, organizationId),
        eq(organizationMembership.userId, userId),
      ),
    );
  return membership;
}

// Scoped to the organization, so a membership id from another organization finds nothing.
export async function findMembershipById(
  executor: Executor,
  organizationId: string,
  membershipId: string,
) {
  const [membership] = await executor
    .select(membershipWithRole)
    .from(organizationMembership)
    .innerJoin(resourceRole, eq(resourceRole.id, organizationMembership.resourceRoleId))
    .where(
      and(
        eq(organizationMembership.organizationId, organizationId),
        eq(organizationMembership.id, membershipId),
      ),
    );
  return membership;
}

// Returns the updated membership, or undefined when it isn't in this organization.
export async function updateMembershipRole(
  executor: Executor,
  organizationId: string,
  membershipId: string,
  resourceRoleId: string,
) {
  const [updated] = await executor
    .update(organizationMembership)
    .set({ resourceRoleId })
    .where(
      and(
        eq(organizationMembership.organizationId, organizationId),
        eq(organizationMembership.id, membershipId),
      ),
    )
    .returning({ id: organizationMembership.id });
  if (!updated) return undefined;
  return findMembershipById(executor, organizationId, membershipId);
}

// joined_at records when the member first became active, so it is only ever set once.
export async function updateMembershipStatus(
  executor: Executor,
  organizationId: string,
  membershipId: string,
  status: "invited" | "active" | "removed",
) {
  const [updated] = await executor
    .update(organizationMembership)
    .set({
      status,
      ...(status === "active"
        ? { joinedAt: sql`coalesce(${organizationMembership.joinedAt}, now())` }
        : {}),
    })
    .where(
      and(
        eq(organizationMembership.organizationId, organizationId),
        eq(organizationMembership.id, membershipId),
      ),
    )
    .returning();
  return updated;
}

// Adds someone to the organization, or brings back the membership they already have: there is only
// ever one per person. joined_at keeps the first time they became active.
export async function activateMembership(
  executor: Executor,
  organizationId: string,
  userId: string,
  resourceRoleId: string,
) {
  await executor
    .insert(organizationMembership)
    .values({ organizationId, userId, resourceRoleId, status: "active", joinedAt: sql`now()` })
    .onConflictDoUpdate({
      target: [organizationMembership.organizationId, organizationMembership.userId],
      set: {
        resourceRoleId,
        status: "active",
        joinedAt: sql`coalesce(${organizationMembership.joinedAt}, now())`,
      },
    });
  return findMembershipByUser(executor, organizationId, userId);
}

// The organization's type and member limit, without taking the lock.
export async function findOrganizationSettings(executor: Executor, organizationId: string) {
  const [found] = await executor
    .select({
      id: organization.id,
      organizationType: organization.organizationType,
      memberLimit: organization.memberLimit,
      ownerUserId: organization.ownerUserId,
    })
    .from(organization)
    .where(eq(organization.id, organizationId));
  return found;
}

// Locks the organization row until the transaction ends, so membership changes that depend on the
// whole membership (last manager, member limit) can't race each other. Call it inside a transaction.
// "no key update" still makes callers wait for each other, but unlike "update" it doesn't block the
// foreign-key checks of unrelated inserts (a garden or invite for this organization).
export async function lockOrganization(executor: Executor, organizationId: string) {
  const [locked] = await executor
    .select({
      id: organization.id,
      organizationType: organization.organizationType,
      memberLimit: organization.memberLimit,
      ownerUserId: organization.ownerUserId,
    })
    .from(organization)
    .where(eq(organization.id, organizationId))
    .for("no key update");
  return locked;
}

// Used for the last-manager rule: how many active members could still manage the organization.
export async function countActiveMembersWithCapability(
  executor: Executor,
  organizationId: string,
  capabilityKey: string,
  options: { excluding?: string } = {},
) {
  const [row] = await executor
    .select({ total: count() })
    .from(organizationMembership)
    .where(
      and(
        eq(organizationMembership.organizationId, organizationId),
        eq(organizationMembership.status, "active"),
        options.excluding ? ne(organizationMembership.id, options.excluding) : undefined,
        inArray(
          organizationMembership.resourceRoleId,
          executor
            .select({ id: roleCapability.resourceRoleId })
            .from(roleCapability)
            .innerJoin(capability, eq(capability.id, roleCapability.capabilityId))
            .where(eq(capability.key, capabilityKey)),
        ),
      ),
    );
  return row?.total ?? 0;
}

// Used for the member limit, which counts people who have been invited as well as active members.
export async function countMembershipsTowardLimit(executor: Executor, organizationId: string) {
  const [row] = await executor
    .select({ total: count() })
    .from(organizationMembership)
    .where(
      and(
        eq(organizationMembership.organizationId, organizationId),
        inArray(organizationMembership.status, ["invited", "active"]),
      ),
    );
  return row?.total ?? 0;
}

// For routes that name a membership without its organization.
export async function findMembershipOrganizationId(executor: Executor, membershipId: string) {
  const [row] = await executor
    .select({ organizationId: organizationMembership.organizationId })
    .from(organizationMembership)
    .where(eq(organizationMembership.id, membershipId));
  return row?.organizationId;
}

export type Membership = NonNullable<Awaited<ReturnType<typeof findMembershipById>>>;
export type LockedOrganization = NonNullable<Awaited<ReturnType<typeof lockOrganization>>>;

export async function setOrganizationOwner(
  executor: Executor,
  organizationId: string,
  ownerUserId: string,
) {
  await executor
    .update(organization)
    .set({ ownerUserId })
    .where(eq(organization.id, organizationId));
}

// Every membership a user has, with any status, ordered by organization so
// callers that lock the organizations do it in the same order.
export async function listMembershipsOfUser(executor: Executor, userId: string) {
  return executor
    .select({
      id: organizationMembership.id,
      organizationId: organizationMembership.organizationId,
    })
    .from(organizationMembership)
    .where(eq(organizationMembership.userId, userId))
    .orderBy(asc(organizationMembership.organizationId));
}

// Whether the user deleted their account. Supabase Auth keeps a deleted login's row and stamps it.
function loginDeleted(userId: SQLWrapper | string) {
  return sql<boolean>`exists (select 1 from auth.users where id = ${userId} and deleted_at is not null)`;
}

export async function isAccountDeleted(executor: Executor, userId: string) {
  const [row] = await executor.execute<{ deleted: boolean }>(
    sql`select ${loginDeleted(userId)} as deleted`,
  );
  return row?.deleted === true;
}
