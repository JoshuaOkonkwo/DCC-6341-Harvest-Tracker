import { and, asc, count, desc, eq } from "drizzle-orm";

import { db } from "../db/index.js";
import {
  garden,
  gardenBed,
  organization,
  organizationMembership,
  planting,
  profile,
} from "../db/schema/index.js";
import type { DashboardSummary } from "../types/dashboard.js";

export async function findDashboardSummary(
  userId: string,
  _timeZone: string,
): Promise<DashboardSummary> {
  return db.transaction(
    async (tx) => {
      const [userProfile] = await tx
        .select({
          firstName: profile.firstName,
          lastName: profile.lastName,
        })
        .from(profile)
        .where(eq(profile.id, userId))
        .limit(1);

      if (!userProfile) {
        throw new Error("Dashboard profile was not found.");
      }

      const [gardenTotal] = await tx
        .select({
          total: count(),
        })
        .from(garden)
        .where(eq(garden.ownerUserId, userId));

      const gardenCount = gardenTotal?.total ?? 0;

      const dashboard: DashboardSummary = {
        profile: userProfile,
        gardenCount,
        gardenSnapshot: null,
        todayHarvests: [],
        weeklyYield: [],
        community: null,
      };

      // Return the empty dashboard before querying any card details.
      if (gardenCount === 0) {
        return dashboard;
      }

      const [latestGarden] = await tx
        .select({
          id: garden.id,
          name: garden.name,
        })
        .from(garden)
        .where(eq(garden.ownerUserId, userId))
        .orderBy(desc(garden.createdAt), asc(garden.id))
        .limit(1);

      if (latestGarden) {
        const [plantingTotal] = await tx
          .select({
            total: count(),
          })
          .from(planting)
          .innerJoin(gardenBed, eq(planting.gardenBedId, gardenBed.id))
          .where(and(eq(gardenBed.gardenId, latestGarden.id), eq(planting.status, "active")));

        dashboard.gardenSnapshot = {
          id: latestGarden.id,
          name: latestGarden.name,
          plantCount: plantingTotal?.total ?? 0,
        };
      }

      // Select one organization where this user is an active member.
      const [membership] = await tx
        .select({
          id: organization.id,
          name: organization.name,
        })
        .from(organizationMembership)
        .innerJoin(organization, eq(organizationMembership.organizationId, organization.id))
        .where(
          and(
            eq(organizationMembership.userId, userId),
            eq(organizationMembership.status, "active"),
          ),
        )
        .orderBy(asc(organization.name), asc(organization.id))
        .limit(1);

      if (membership) {
        const [memberTotal] = await tx
          .select({
            total: count(),
          })
          .from(organizationMembership)
          .where(
            and(
              eq(organizationMembership.organizationId, membership.id),
              eq(organizationMembership.status, "active"),
            ),
          );

        // Only an aggregate count is returned for organization gardens.
        const [communityGardenTotal] = await tx
          .select({
            total: count(),
          })
          .from(garden)
          .where(eq(garden.organizationId, membership.id));

        dashboard.community = {
          id: membership.id,
          name: membership.name,
          memberCount: memberTotal?.total ?? 0,
          gardenCount: communityGardenTotal?.total ?? 0,
        };
      }

      return dashboard;
    },
    {
      isolationLevel: "repeatable read",
      accessMode: "read only",
    },
  );
}
