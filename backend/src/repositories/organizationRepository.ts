import { and, count, eq, inArray, isNull } from "drizzle-orm";
import { db } from "../db/index.js";
import { organization, organizationMembership, resourceRole } from "../db/schema/index.js";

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
};

// Creates the organization and the creator's active Manager membership atomically.
export async function createOrganizationWithManager(userId: string, input: NewOrganization) {
  return db.transaction(async (tx) => {
    const [managerRole] = await tx
      .select({ id: resourceRole.id })
      .from(resourceRole)
      .where(
        and(
          isNull(resourceRole.organizationId),
          eq(resourceRole.name, "Manager"),
          eq(resourceRole.isMembershipRole, true),
        ),
      );
    if (!managerRole) {
      throw new Error("Built-in Manager role is missing");
    }

    const [org] = await tx
      .insert(organization)
      .values({ ...input, createdByUserId: userId })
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
  });
}

export type OrganizationUpdateContext = {
  organization: typeof organization.$inferSelect | undefined;
  caller:
    | {
        status: "invited" | "active" | "removed";
        roleName: string;
        roleOrganizationId: string | null;
      }
    | undefined;
  occupiedSeats: number;
};

// Locks the organization row, gathers the facts, lets the service's `authorize` callback
// accept or reject them (by throwing), then applies the changes, all in one transaction.
export async function changeOrganization(
  organizationId: string,
  userId: string,
  changes: OrganizationChanges,
  authorize: (context: OrganizationUpdateContext) => void,
) {
  return db.transaction(async (tx) => {
    const [org] = await tx
      .select()
      .from(organization)
      .where(eq(organization.id, organizationId))
      .for("update");

    const [caller] = await tx
      .select({
        status: organizationMembership.status,
        roleName: resourceRole.name,
        roleOrganizationId: resourceRole.organizationId,
      })
      .from(organizationMembership)
      .innerJoin(resourceRole, eq(organizationMembership.resourceRoleId, resourceRole.id))
      .where(
        and(
          eq(organizationMembership.organizationId, organizationId),
          eq(organizationMembership.userId, userId),
        ),
      );

    const [seats] = await tx
      .select({ count: count() })
      .from(organizationMembership)
      .where(
        and(
          eq(organizationMembership.organizationId, organizationId),
          inArray(organizationMembership.status, ["invited", "active"]),
        ),
      );

    authorize({ organization: org, caller, occupiedSeats: seats?.count ?? 0 });

    const [updated] = await tx
      .update(organization)
      .set(changes)
      .where(eq(organization.id, organizationId))
      .returning();
    if (!updated) {
      throw new Error("Failed to update organization");
    }
    return updated;
  });
}
