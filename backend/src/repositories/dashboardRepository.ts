import { and, asc, between, count, desc, eq, inArray, ne, sql, sum } from "drizzle-orm";

import type { AnyPgColumn } from "drizzle-orm/pg-core";

import type { Executor } from "./executor.js";
import { pictureKey } from "./organizationRepository.js";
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
      logoObjectKey: pictureKey(organization.logoStoredFileId),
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

// This week's harvests in the caller's personal gardens, from Sunday to today: each one's day, and
// its amount with weights converted to kg (custom and count units kept as they are). Amounts stay
// PostgreSQL numeric until they're added up.
function weeklyAmounts(tx: Executor, userId: string, period: { today: string; weekStart: string }) {
  const harvestDay = sql<string>`(${harvest.harvestedAt} at time zone 'UTC')::date`;
  const trimmedUnit = sql<string>`btrim(${harvest.yieldUnit})`;
  const normalizedUnit = sql<string>`lower(${trimmedUnit})`;
  return tx.$with("dashboard_harvest_amounts").as(
    tx
      .select({
        day: sql<string>`to_char(${harvestDay}, 'YYYY-MM-DD')`.as("day"),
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
}

// This week's yield across the caller's personal gardens, one total per unit. Weights are
// converted to kg; custom and count units stay apart.
export async function findWeeklyYield(
  tx: Executor,
  userId: string,
  period: { today: string; weekStart: string },
) {
  const amounts = weeklyAmounts(tx, userId, period);
  const rows = await tx
    .with(amounts)
    .select({ unit: amounts.unit, quantity: sum(amounts.quantity) })
    .from(amounts)
    .groupBy(amounts.unit)
    .orderBy(asc(amounts.unit));
  return rows.map((row) => ({ quantity: Number(row.quantity), unit: row.unit }));
}

// This week's harvests by weight, in kg, for each day that has one. Count and custom units can't be
// added to weights, so they're left out.
export async function findDailyYield(
  tx: Executor,
  userId: string,
  period: { today: string; weekStart: string },
) {
  const amounts = weeklyAmounts(tx, userId, period);
  const rows = await tx
    .with(amounts)
    .select({ day: amounts.day, kg: sum(amounts.quantity) })
    .from(amounts)
    .where(eq(amounts.unit, "kg"))
    .groupBy(amounts.day)
    .orderBy(asc(amounts.day));
  return rows.map((row) => ({ day: row.day, kg: Number(row.kg) }));
}

// The unfinished plantings the caller most recently recorded something on (planted, or added an
// observation, harvest, or growth stage to), newest first, at most `limit`, with their gardens.
// Whether they can still see each garden is checked by the caller of this.
export async function findRecentPlantings(tx: Executor, userId: string, limit: number) {
  const created = tx
    .select({
      plantingId: sql<string>`${planting.id}`.as("planting_id"),
      at: sql<Date>`${planting.createdAt}`.as("at"),
    })
    .from(planting)
    .where(eq(planting.createdByUserId, userId));
  const observed = tx
    .select({ plantingId: growthObservation.plantingId, at: growthObservation.createdAt })
    .from(growthObservation)
    .where(eq(growthObservation.recordedByUserId, userId));
  const harvested = tx
    .select({ plantingId: harvest.plantingId, at: harvest.createdAt })
    .from(harvest)
    .where(eq(harvest.recordedByUserId, userId));
  const staged = tx
    .select({ plantingId: milestone.plantingId, at: milestone.createdAt })
    .from(milestone)
    .where(eq(milestone.recordedByUserId, userId));
  const activity = created
    .unionAll(observed)
    .unionAll(harvested)
    .unionAll(staged)
    .as("dashboard_recent_activity");
  const latest = sql<Date>`max(${activity.at})`;
  return tx
    .select({
      id: planting.id,
      cropName: planting.cropName,
      variety: planting.variety,
      bedName: gardenBed.name,
      gardenId: garden.id,
      gardenName: garden.name,
      ownerUserId: garden.ownerUserId,
      organizationId: garden.organizationId,
      isPublic: garden.isPublic,
    })
    .from(activity)
    .innerJoin(planting, eq(planting.id, activity.plantingId))
    .innerJoin(gardenBed, eq(gardenBed.id, planting.gardenBedId))
    .innerJoin(garden, eq(garden.id, gardenBed.gardenId))
    .where(ne(planting.status, "completed"))
    .groupBy(planting.id, gardenBed.name, garden.id)
    .orderBy(desc(latest), desc(planting.id))
    .limit(limit);
}
