import { and, count, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import {
  organization,
  organizationMembership,
  resourceRole,
  storedFile,
} from "../db/schema/index.js";
import type { Executor } from "./executor.js";
import { afterCursor, createdAtText, toPage, type PageCursor } from "./keysetPage.js";

export type NewOrganization = {
  name: string;
  organizationType: "standard" | "educational";
  description?: string;
  isPublic?: boolean;
  memberLimit?: number;
};

// Fields a manager can change. A field left out stays as it is; null clears description
// and removes the member limit.
export type OrganizationChanges = {
  name?: string;
  description?: string | null;
  isPublic?: boolean;
  memberLimit?: number | null;
  organizationType?: "standard" | "educational";
  color?: string | null;
};

// Creates the organization atomically with the creator as its owner, holding the top role, Manager.
export async function createOrganizationWithManager(userId: string, input: NewOrganization) {
  return db.transaction((tx) => insertOrganizationWithManager(tx, userId, input));
}

// Creates the organization and makes the creator its owner and a Manager, inside the caller's
// transaction.
export async function insertOrganizationWithManager(
  tx: Executor,
  userId: string,
  input: NewOrganization,
) {
  const topRole = "Manager";
  const [managerRole] = await tx
    .select({ id: resourceRole.id })
    .from(resourceRole)
    .where(
      and(
        isNull(resourceRole.organizationId),
        eq(resourceRole.name, topRole),
        eq(resourceRole.isMembershipRole, true),
      ),
    );
  if (!managerRole) {
    throw new Error(`Built-in ${topRole} role is missing`);
  }

  const [org] = await tx
    .insert(organization)
    .values({ ...input, createdByUserId: userId, ownerUserId: userId })
    .returning();
  if (!org) {
    throw new Error("Failed to create organization");
  }

  await tx.insert(organizationMembership).values({
    organizationId: org.id,
    userId,
    resourceRoleId: managerRole.id,
    status: "active",
    joinedAt: new Date(),
  });

  return org;
}

// Applies the changes and returns the updated row, or undefined if the organization is gone. The
// caller checks permission and locks the row first.
export async function patchOrganization(
  executor: Executor,
  organizationId: string,
  changes: OrganizationChanges,
) {
  const [updated] = await executor
    .update(organization)
    .set(changes)
    .where(eq(organization.id, organizationId))
    .returning();
  return updated;
}

// Where in Storage an organization's banner or logo is, or null when it has none.
export function pictureKey(
  column: typeof organization.bannerStoredFileId | typeof organization.logoStoredFileId,
) {
  return sql<
    string | null
  >`(select ${storedFile.storageObjectKey} from ${storedFile} where ${storedFile.id} = ${column})`;
}

// An organization's own columns, where its pictures are, and the role the user holds in it.
const organizationWithRole = {
  id: organization.id,
  organizationType: organization.organizationType,
  name: organization.name,
  description: organization.description,
  isPublic: organization.isPublic,
  memberLimit: organization.memberLimit,
  color: organization.color,
  bannerObjectKey: pictureKey(organization.bannerStoredFileId),
  logoObjectKey: pictureKey(organization.logoStoredFileId),
  ownerUserId: organization.ownerUserId,
  createdByUserId: organization.createdByUserId,
  createdAt: organization.createdAt,
  updatedAt: organization.updatedAt,
  roleId: resourceRole.id,
  roleName: resourceRole.name,
};

function activeMembershipOf(userId: string) {
  return and(
    eq(organizationMembership.userId, userId),
    eq(organizationMembership.status, "active"),
  );
}

// The organizations the user is an active member of, newest organization first.
export async function listOrganizationsOf(
  executor: Executor,
  userId: string,
  options: { limit: number; after?: PageCursor },
) {
  const rows = await executor
    .select({ ...organizationWithRole, createdAtExact: createdAtText(organization.createdAt) })
    .from(organizationMembership)
    .innerJoin(organization, eq(organization.id, organizationMembership.organizationId))
    .innerJoin(resourceRole, eq(resourceRole.id, organizationMembership.resourceRoleId))
    .where(
      and(
        activeMembershipOf(userId),
        afterCursor(
          { createdAt: organization.createdAt, id: organization.id },
          options.after,
          "desc",
        ),
      ),
    )
    .orderBy(desc(organization.createdAt), desc(organization.id))
    .limit(options.limit + 1);

  return toPage(rows, options.limit, (row) => row.id);
}

// An organization's name, or undefined if there's no such organization. Says nothing else about it,
// so it's safe to show anyone who can see something the organization owns, such as a public garden.
export async function findOrganizationName(executor: Executor, organizationId: string) {
  const [found] = await executor
    .select({ name: organization.name })
    .from(organization)
    .where(eq(organization.id, organizationId));
  return found?.name;
}

export type OrganizationPicture = "banner" | "logo";

const PICTURE_COLUMN = {
  banner: "bannerStoredFileId",
  logo: "logoStoredFileId",
} as const;

// The file an organization's banner or logo is now, if any. Call it with the organization locked.
export async function findOrganizationPicture(
  executor: Executor,
  organizationId: string,
  picture: OrganizationPicture,
) {
  const [found] = await executor
    .select({ id: storedFile.id, storageObjectKey: storedFile.storageObjectKey })
    .from(organization)
    .innerJoin(storedFile, eq(storedFile.id, organization[PICTURE_COLUMN[picture]]))
    .where(eq(organization.id, organizationId));
  return found;
}

// Points an organization's banner or logo at a file, or at nothing with null.
export async function setOrganizationPicture(
  executor: Executor,
  organizationId: string,
  picture: OrganizationPicture,
  storedFileId: string | null,
) {
  await executor
    .update(organization)
    .set({ [PICTURE_COLUMN[picture]]: storedFileId })
    .where(eq(organization.id, organizationId));
}

// Whether a file is already some organization's banner or logo.
export async function storedFileIsOrganizationPicture(executor: Executor, storedFileId: string) {
  const [found] = await executor
    .select({ id: organization.id })
    .from(organization)
    .where(
      or(
        eq(organization.bannerStoredFileId, storedFileId),
        eq(organization.logoStoredFileId, storedFileId),
      ),
    );
  return found !== undefined;
}

// One organization, if the user is an active member of it.
export async function findOrganizationOf(
  executor: Executor,
  organizationId: string,
  userId: string,
) {
  const [found] = await executor
    .select(organizationWithRole)
    .from(organizationMembership)
    .innerJoin(organization, eq(organization.id, organizationMembership.organizationId))
    .innerJoin(resourceRole, eq(resourceRole.id, organizationMembership.resourceRoleId))
    .where(
      and(eq(organizationMembership.organizationId, organizationId), activeMembershipOf(userId)),
    );
  return found;
}

// How many invited and active members each organization has, which is what the member limit counts.
// Organizations with none are left out of the map.
export async function countMembershipsTowardLimitByOrganization(
  executor: Executor,
  organizationIds: string[],
) {
  const counts = new Map<string, number>();
  if (organizationIds.length === 0) return counts;
  const rows = await executor
    .select({ organizationId: organizationMembership.organizationId, total: count() })
    .from(organizationMembership)
    .where(
      and(
        inArray(organizationMembership.organizationId, organizationIds),
        inArray(organizationMembership.status, ["invited", "active"]),
      ),
    )
    .groupBy(organizationMembership.organizationId);
  for (const row of rows) counts.set(row.organizationId, row.total);
  return counts;
}

// The organizations a user owns, by name, for telling them what to hand over before they delete
// their account.
export async function listOrganizationNamesOwnedBy(executor: Executor, userId: string) {
  const rows = await executor
    .select({ name: organization.name })
    .from(organization)
    .where(eq(organization.ownerUserId, userId))
    .orderBy(organization.name);
  return rows.map((row) => row.name);
}
