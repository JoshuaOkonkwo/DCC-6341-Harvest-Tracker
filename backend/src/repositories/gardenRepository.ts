import { and, desc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import {
  capability,
  garden,
  gardenPermission,
  organizationMembership,
  roleCapability,
} from "../db/schema/index.js";
import type { Executor } from "./executor.js";
import { afterCursor, createdAtText, toPage, type PageCursor } from "./keysetPage.js";

// The role a member holds on a garden: their override for it if they have one, otherwise their role
// across the organization. Used in queries that join both tables.
const heldRoleId = sql<
  string | null
>`coalesce(${gardenPermission.resourceRoleId}, ${organizationMembership.resourceRoleId})`;

export type NewGarden = {
  name: string;
  description?: string;
  ownerUserId?: string;
  organizationId?: string;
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

// The role a user holds on an organization garden: their override for that garden if they have
// one, otherwise their role across the organization. Only active members hold a role. See the
// authorization rule in docs/data-model.md.
export async function findRoleOnGarden(
  executor: Executor,
  target: { id: string; organizationId: string },
  userId: string,
) {
  const [found] = await executor
    .select({ roleId: heldRoleId })
    .from(organizationMembership)
    .leftJoin(
      gardenPermission,
      and(
        eq(gardenPermission.organizationMembershipId, organizationMembership.id),
        eq(gardenPermission.gardenId, target.id),
      ),
    )
    .where(
      and(
        eq(organizationMembership.organizationId, target.organizationId),
        eq(organizationMembership.userId, userId),
        eq(organizationMembership.status, "active"),
      ),
    );
  return found?.roleId;
}

// The gardens a user can see: their own personal gardens, and organization gardens where their role
// (or their override for that garden) has the view capability. Newest first. For an organization
// garden, roleId is the role the user holds on it; for a personal garden it is null. Given an
// organizationId, only that organization's gardens are listed, under the same rule.
export async function listGardensVisibleTo(
  executor: Executor,
  userId: string,
  options: { limit: number; after?: PageCursor; organizationId?: string },
) {
  const rolesThatCanView = executor
    .select({ id: roleCapability.resourceRoleId })
    .from(roleCapability)
    .innerJoin(capability, eq(capability.id, roleCapability.capabilityId))
    .where(eq(capability.key, "view"));

  const rows = await executor
    .select({
      id: garden.id,
      name: garden.name,
      description: garden.description,
      ownerUserId: garden.ownerUserId,
      organizationId: garden.organizationId,
      createdByUserId: garden.createdByUserId,
      createdAt: garden.createdAt,
      updatedAt: garden.updatedAt,
      roleId: heldRoleId,
      createdAtExact: createdAtText(garden.createdAt),
    })
    .from(garden)
    .leftJoin(
      organizationMembership,
      and(
        eq(organizationMembership.organizationId, garden.organizationId),
        eq(organizationMembership.userId, userId),
        eq(organizationMembership.status, "active"),
      ),
    )
    .leftJoin(
      gardenPermission,
      and(
        eq(gardenPermission.gardenId, garden.id),
        eq(gardenPermission.organizationMembershipId, organizationMembership.id),
      ),
    )
    .where(
      and(
        or(
          eq(garden.ownerUserId, userId),
          and(isNotNull(organizationMembership.id), inArray(heldRoleId, rolesThatCanView)),
        ),
        options.organizationId ? eq(garden.organizationId, options.organizationId) : undefined,
        afterCursor({ createdAt: garden.createdAt, id: garden.id }, options.after, "desc"),
      ),
    )
    .orderBy(desc(garden.createdAt), desc(garden.id))
    .limit(options.limit + 1);

  return toPage(rows, options.limit, (row) => row.id);
}
