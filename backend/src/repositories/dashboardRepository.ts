import { and, asc, between, count, desc, eq, inArray, min, sql, sum } from "drizzle-orm";

import type { Executor } from "./executor.js";
import {
  garden,
  gardenBed,
  harvest,
  organization,
  organizationMembership,
  planting,
  profile,
} from "../db/schema/index.js";
import type { DashboardSummary } from "../types/dashboard.js";

export async function findDashboardSummary(
  tx: Executor,
  userId: string,
): Promise<DashboardSummary> {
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
      and(eq(organizationMembership.userId, userId), eq(organizationMembership.status, "active")),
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
}

// A single query provides both cards, aggregating in PostgreSQL numeric before adapting to
// the dashboard's existing number-valued response. Weight uses kg; custom/count units stay apart.
export async function findDashboardHarvestTotals(
  tx: Executor,
  userId: string,
  period: { today: string; weekStart: string },
) {
  const harvestDay = sql<string>`(${harvest.harvestedAt} at time zone 'UTC')::date`;
  const trimmedUnit = sql<string>`btrim(${harvest.yieldUnit})`;
  const normalizedUnit = sql<string>`lower(${trimmedUnit})`;
  const amounts = tx.$with("dashboard_harvest_amounts").as(
    tx
      .select({
        cropName: sql<string>`btrim(${planting.cropName})`.as("crop_name"),
        day: harvestDay.as("harvest_day"),
        unit: sql<string>`case
        when ${inArray(normalizedUnit, ["g", "kg", "oz", "lb"])} then 'kg'
        else ${trimmedUnit} end`.as("unit"),
        quantity: sql<string>`${harvest.yieldQuantity} * case ${normalizedUnit}
        when 'g' then 0.001::numeric
        when 'oz' then 0.028349523125::numeric
        when 'lb' then 0.45359237::numeric
        else 1::numeric end`.as("quantity"),
      })
      .from(harvest)
      .innerJoin(planting, eq(harvest.plantingId, planting.id))
      .innerJoin(gardenBed, eq(planting.gardenBedId, gardenBed.id))
      .innerJoin(garden, eq(gardenBed.gardenId, garden.id))
      .where(
        and(eq(garden.ownerUserId, userId), between(harvestDay, period.weekStart, period.today)),
      ),
  );
  const todayTotals = tx
    .select({
      period: sql<"today" | "week">`'today'`.as("period"),
      cropName: min(amounts.cropName).as("crop_name"),
      unit: amounts.unit,
      quantity: sum(amounts.quantity).as("quantity"),
    })
    .from(amounts)
    .where(eq(amounts.day, period.today))
    .groupBy(sql`lower(${amounts.cropName})`, amounts.unit);
  const weekTotals = tx
    .select({
      period: sql<"today" | "week">`'week'`.as("period"),
      cropName: sql<string | null>`null`.as("crop_name"),
      unit: amounts.unit,
      quantity: sum(amounts.quantity).as("quantity"),
    })
    .from(amounts)
    .groupBy(amounts.unit);
  const totals = todayTotals.unionAll(weekTotals).as("dashboard_harvest_totals");
  const rows = await tx
    .with(amounts)
    .select()
    .from(totals)
    .orderBy(asc(totals.period), asc(totals.cropName), asc(totals.unit));
  return {
    todayHarvests: rows
      .filter((row) => row.period === "today")
      .map((row) => ({
        cropName: row.cropName!,
        quantity: Number(row.quantity),
        unit: row.unit,
      })),
    weeklyYield: rows
      .filter((row) => row.period === "week")
      .map((row) => ({
        quantity: Number(row.quantity),
        unit: row.unit,
      })),
  };
}
