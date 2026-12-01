import { and, between, count, eq, inArray, sql } from "drizzle-orm";

import { gardenBed, growthObservation, harvest, planting } from "../db/schema/index.js";
import type { Executor } from "./executor.js";

type Days = { from: string; to: string; timeZone: string };

// How many harvests, observations, and new plantings these gardens have between two calendar days.
// Harvest and planting dates are calendar days stored at noon UTC, so they're read as UTC days; an
// observation is a moment, so it's read in the viewer's time zone.
export async function countActivityBetween(executor: Executor, gardenIds: string[], days: Days) {
  if (gardenIds.length === 0) return { harvests: 0, observations: 0, plantings: 0 };
  const inGardens = inArray(gardenBed.gardenId, gardenIds);
  const utcDay = (column: typeof harvest.harvestedAt | typeof planting.plantedAt) =>
    sql`(${column} at time zone 'UTC')::date`;
  const localDay = sql`(${growthObservation.observedAt} at time zone ${days.timeZone})::date`;

  const [harvests] = await executor
    .select({ n: count() })
    .from(harvest)
    .innerJoin(planting, eq(planting.id, harvest.plantingId))
    .innerJoin(gardenBed, eq(gardenBed.id, planting.gardenBedId))
    .where(and(inGardens, between(utcDay(harvest.harvestedAt), days.from, days.to)));
  const [observations] = await executor
    .select({ n: count() })
    .from(growthObservation)
    .innerJoin(planting, eq(planting.id, growthObservation.plantingId))
    .innerJoin(gardenBed, eq(gardenBed.id, planting.gardenBedId))
    .where(and(inGardens, between(localDay, days.from, days.to)));
  const [plantings] = await executor
    .select({ n: count() })
    .from(planting)
    .innerJoin(gardenBed, eq(gardenBed.id, planting.gardenBedId))
    .where(and(inGardens, between(utcDay(planting.plantedAt), days.from, days.to)));
  return {
    harvests: harvests?.n ?? 0,
    observations: observations?.n ?? 0,
    plantings: plantings?.n ?? 0,
  };
}
