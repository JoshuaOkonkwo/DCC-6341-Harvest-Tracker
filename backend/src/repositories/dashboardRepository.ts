import { and, asc, between, count, desc, eq, inArray, sql, sum } from "drizzle-orm";

import type { AnyPgColumn } from "drizzle-orm/pg-core";

import type { Executor } from "./executor.js";
import {
  garden,
  gardenBed,
  growthObservation,
  harvest,
  milestone,
  organization,
  organizationMembership,
  planting,
  profile,
  resourceRole,
} from "../db/schema/index.js";
import type { DashboardSummary, LatestHarvest, OrganizationActivity } from "../types/dashboard.js";

// The caller's profile, how many personal gardens they have, and the newest of them.
export async function findDashboardGardens(
  tx: Executor,
  userId: string,
): Promise<Pick<DashboardSummary, "profile" | "gardenCount" | "gardenSnapshot">> {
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
  if (gardenCount === 0) return { profile: userProfile, gardenCount, gardenSnapshot: null };

  const [latestGarden] = await tx
    .select({
      id: garden.id,
      name: garden.name,
    })
    .from(garden)
    .where(eq(garden.ownerUserId, userId))
    .orderBy(desc(garden.createdAt), asc(garden.id))
    .limit(1);

  if (!latestGarden) return { profile: userProfile, gardenCount, gardenSnapshot: null };

  const [plantingTotal] = await tx
    .select({
      total: count(),
    })
    .from(planting)
    .innerJoin(gardenBed, eq(planting.gardenBedId, gardenBed.id))
    .where(and(eq(gardenBed.gardenId, latestGarden.id), eq(planting.status, "active")));

  return {
    profile: userProfile,
    gardenCount,
    gardenSnapshot: {
      id: latestGarden.id,
      name: latestGarden.name,
      plantCount: plantingTotal?.total ?? 0,
    },
  };
}

// The caller's active memberships, most recently joined first, with their role there and whether
// they own the organization.
export async function findActiveMemberships(tx: Executor, userId: string) {
  return tx
    .select({
      organizationId: organization.id,
      name: organization.name,
      roleName: resourceRole.name,
      isOwner: sql<boolean>`${organization.ownerUserId} = ${userId}`,
    })
    .from(organizationMembership)
    .innerJoin(organization, eq(organization.id, organizationMembership.organizationId))
    .innerJoin(resourceRole, eq(resourceRole.id, organizationMembership.resourceRoleId))
    .where(
      and(eq(organizationMembership.userId, userId), eq(organizationMembership.status, "active")),
    )
    .orderBy(
      desc(sql`coalesce(${organizationMembership.joinedAt}, ${organizationMembership.createdAt})`),
      asc(organization.id),
    );
}

export async function countActiveMembers(tx: Executor, organizationId: string) {
  const [total] = await tx
    .select({ total: count() })
    .from(organizationMembership)
    .where(
      and(
        eq(organizationMembership.organizationId, organizationId),
        eq(organizationMembership.status, "active"),
      ),
    );
  return total?.total ?? 0;
}

// The newest planting, observation, harvest, or growth stage the caller recorded in any of these
// gardens, with the organization the garden belongs to. Undefined when there is none.
export async function findLatestActivity(tx: Executor, userId: string, gardenIds: string[]) {
  if (gardenIds.length === 0) return undefined;

  function recorded(kind: OrganizationActivity["kind"], at: AnyPgColumn, recordedBy: AnyPgColumn) {
    return {
      kind: sql<OrganizationActivity["kind"]>`${kind}::text`.as("kind"),
      organizationId: sql<string>`${garden.organizationId}`.as("organization_id"),
      cropName: sql<string>`${planting.cropName}`.as("crop_name"),
      at: sql<Date>`${at}`.as("at"),
      recordedBy: sql<string>`${recordedBy}`.as("recorded_by"),
    };
  }
  const inGardens = inArray(garden.id, gardenIds);

  const plantings = tx
    .select(recorded("planting", planting.createdAt, planting.createdByUserId))
    .from(planting)
    .innerJoin(gardenBed, eq(gardenBed.id, planting.gardenBedId))
    .innerJoin(garden, eq(garden.id, gardenBed.gardenId))
    .where(and(inGardens, eq(planting.createdByUserId, userId)));
  const observations = tx
    .select(
      recorded("observation", growthObservation.createdAt, growthObservation.recordedByUserId),
    )
    .from(growthObservation)
    .innerJoin(planting, eq(planting.id, growthObservation.plantingId))
    .innerJoin(gardenBed, eq(gardenBed.id, planting.gardenBedId))
    .innerJoin(garden, eq(garden.id, gardenBed.gardenId))
    .where(and(inGardens, eq(growthObservation.recordedByUserId, userId)));
  const harvests = tx
    .select(recorded("harvest", harvest.createdAt, harvest.recordedByUserId))
    .from(harvest)
    .innerJoin(planting, eq(planting.id, harvest.plantingId))
    .innerJoin(gardenBed, eq(gardenBed.id, planting.gardenBedId))
    .innerJoin(garden, eq(garden.id, gardenBed.gardenId))
    .where(and(inGardens, eq(harvest.recordedByUserId, userId)));
  const stages = tx
    .select(recorded("stage", milestone.createdAt, milestone.recordedByUserId))
    .from(milestone)
    .innerJoin(planting, eq(planting.id, milestone.plantingId))
    .innerJoin(gardenBed, eq(gardenBed.id, planting.gardenBedId))
    .innerJoin(garden, eq(garden.id, gardenBed.gardenId))
    .where(and(inGardens, eq(milestone.recordedByUserId, userId)));

  const activity = plantings
    .unionAll(observations)
    .unionAll(harvests)
    .unionAll(stages)
    .as("dashboard_activity");
  const [latest] = await tx
    .select({
      kind: activity.kind,
      organizationId: activity.organizationId,
      cropName: activity.cropName,
      // An ISO 8601 timestamp with its offset.
      at: sql<string>`to_json(${activity.at})#>>'{}'`,
    })
    .from(activity)
    .orderBy(desc(activity.at))
    .limit(1);
  return latest;
}

// The most recent harvest in the caller's personal gardens: the latest day, then the latest recorded.
export async function findLatestHarvest(
  tx: Executor,
  userId: string,
): Promise<LatestHarvest | null> {
  const [latest] = await tx
    .select({
      id: harvest.id,
      plantingId: harvest.plantingId,
      cropName: planting.cropName,
      variety: planting.variety,
      quantity: harvest.yieldQuantity,
      unit: harvest.yieldUnit,
      harvestedOn: sql<string>`to_char((${harvest.harvestedAt} at time zone 'UTC')::date, 'YYYY-MM-DD')`,
      gardenName: garden.name,
      bedName: gardenBed.name,
    })
    .from(harvest)
    .innerJoin(planting, eq(planting.id, harvest.plantingId))
    .innerJoin(gardenBed, eq(gardenBed.id, planting.gardenBedId))
    .innerJoin(garden, eq(garden.id, gardenBed.gardenId))
    .where(eq(garden.ownerUserId, userId))
    .orderBy(desc(harvest.harvestedAt), desc(harvest.createdAt), desc(harvest.id))
    .limit(1);
  return latest ? { ...latest, quantity: Number(latest.quantity) } : null;
}

// This week's yield across the caller's personal gardens, from Sunday to today, aggregated in
// PostgreSQL numeric before adapting to the dashboard's number-valued response. Weights are
// converted to kg; custom and count units stay apart.
export async function findWeeklyYield(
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
  const rows = await tx
    .with(amounts)
    .select({ unit: amounts.unit, quantity: sum(amounts.quantity) })
    .from(amounts)
    .groupBy(amounts.unit)
    .orderBy(asc(amounts.unit));
  return rows.map((row) => ({ quantity: Number(row.quantity), unit: row.unit }));
}
