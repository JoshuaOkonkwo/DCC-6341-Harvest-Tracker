import { and, eq, isNull } from "drizzle-orm";
import { db } from "../db/index.js";
import { organization, organizationMembership, resourceRole } from "../db/schema/index.js";
import type { NewOrganization } from "../services/organizationService.js";

export async function createOrganizationWithManager(userId: string, input: NewOrganization) {
  return db.transaction(async (tx) => {
    const [managerRole] = await tx
      .select({ id: resourceRole.id })
      .from(resourceRole)
      .where(and(isNull(resourceRole.organizationId), eq(resourceRole.name, "Manager")));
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
