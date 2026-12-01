import { and, count, desc, eq, exists, inArray, lt, sql } from "drizzle-orm";
import { garden, gardenBed, harvest, planting } from "../db/schema/index.js";
import { convertedQuantity } from "./convertedQuantity.js";
import type { Executor } from "./executor.js";
import { visibleGardenIds } from "./gardenRepository.js";
import { afterCursor, createdAtText, toPage, type PageCursor } from "./keysetPage.js";

type Planting = Pick<typeof planting.$inferSelect, "id" | "cropName" | "plantedAt">;

function historicalScope(executor: Executor, userId: string, current: Planting) {
  return and(
    inArray(gardenBed.gardenId, visibleGardenIds(executor, userId)),
    eq(sql`lower(btrim(${planting.cropName}))`, sql`lower(btrim(${current.cropName}::text))`),
    lt(planting.plantedAt, current.plantedAt),
    exists(
      executor.select({ id: harvest.id }).from(harvest).where(eq(harvest.plantingId, planting.id)),
    ),
  );
}

export async function listHistoricalYields(
  executor: Executor,
  userId: string,
  current: Planting,
  page: { limit: number; after?: PageCursor },
) {
  const rows = await executor
    .select({
      id: planting.id,
      cropName: planting.cropName,
      variety: planting.variety,
      plantedAt: planting.plantedAt,
      gardenName: garden.name,
      bedName: gardenBed.name,
      createdAtExact: createdAtText(planting.plantedAt),
    })
    .from(planting)
    .innerJoin(gardenBed, eq(planting.gardenBedId, gardenBed.id))
    .innerJoin(garden, eq(gardenBed.gardenId, garden.id))
    .where(
      and(
        historicalScope(executor, userId, current),
        afterCursor({ createdAt: planting.plantedAt, id: planting.id }, page.after, "desc"),
      ),
    )
    .orderBy(desc(planting.plantedAt), desc(planting.id))
    .limit(page.limit + 1);
  return toPage(rows, page.limit, (row) => row.id);
}

export async function isHistoricalYield(
  executor: Executor,
  userId: string,
  current: Planting,
  plantingId: string,
) {
  const [found] = await executor
    .select({ id: planting.id })
    .from(planting)
    .innerJoin(gardenBed, eq(planting.gardenBedId, gardenBed.id))
    .where(and(eq(planting.id, plantingId), historicalScope(executor, userId, current)));
  return Boolean(found);
}

export function recordedYieldUnits(executor: Executor, plantingId: string) {
  return executor
    .select({ unit: harvest.yieldUnit, count: count() })
    .from(harvest)
    .where(eq(harvest.plantingId, plantingId))
    .groupBy(harvest.yieldUnit);
}

function totalYield(executor: Executor, plantingId: string, unit: string, alias: string) {
  const amount = convertedQuantity(harvest.yieldUnit, harvest.yieldQuantity, unit);
  return executor
    .select({
      quantity: sql<string | null>`trim_scale(sum(${amount}))`.as(alias + "_quantity"),
      excludedCount: sql<number>`(count(*) - count(${amount}))::int`.as(alias + "_excluded_count"),
    })
    .from(harvest)
    .where(eq(harvest.plantingId, plantingId));
}

export async function currentYield(executor: Executor, plantingId: string, unit: string) {
  const [total] = await totalYield(executor, plantingId, unit, "current");
  return total;
}

export async function compareYieldTotals(
  executor: Executor,
  currentId: string,
  unit: string,
  baseline: { plantingId: string } | { quantity: string; unit: string },
) {
  const current = totalYield(executor, currentId, unit, "current").as("current_yield");
  if ("plantingId" in baseline) {
    const historic = totalYield(executor, baseline.plantingId, unit, "historical").as(
      "historical_yield",
    );
    const [result] = await executor
      .select({
        current: { quantity: current.quantity, excludedCount: current.excludedCount },
        baseline: { quantity: historic.quantity, excludedCount: historic.excludedCount },
        difference: sql<string | null>`trim_scale(${current.quantity} - ${historic.quantity})`,
      })
      .from(current)
      .crossJoin(historic);
    return result;
  }
  const expected = convertedQuantity(
    sql`${baseline.unit}::text`,
    sql`${baseline.quantity}::numeric`,
    unit,
  );
  const [result] = await executor
    .select({
      current: { quantity: current.quantity, excludedCount: current.excludedCount },
      baseline: {
        quantity: sql<string | null>`trim_scale(${expected})`,
        excludedCount: sql<number>`0`,
      },
      difference: sql<string | null>`trim_scale(${current.quantity} - (${expected}))`,
    })
    .from(current);
  return result;
}
