import {
  and,
  asc,
  between,
  count,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  min,
  or,
  sql,
  sum,
  type SQLWrapper,
} from "drizzle-orm";
import {
  garden,
  gardenBed,
  growthObservation,
  harvest,
  observationMeasurement,
  organization,
  planting,
} from "../db/schema/index.js";
import { httpError } from "../lib/httpError.js";
import {
  standardUnits,
  unitSpec,
  compatibleUnits,
  unitKey,
  type StatisticsSelection,
  type StatisticsQuery,
} from "../lib/statistics.js";
import type { Executor } from "./executor.js";
import { visibleGardenIds } from "./gardenRepository.js";

export type Choice = {
  id: string;
  label: string;
  // A garden's organization, for an organization garden.
  detail?: string | null;
  crop?: string;
  gardenId?: string;
  plantedAt?: string;
  cropName?: string;
  variety?: string | null;
  gardenName?: string;
  bedName?: string;
};

// Every selector and dataset starts with this filter: plantings in gardens the caller can see in a
// list, their own and their organizations' (gardenRepository's visibleGardenIds). Other people's
// public gardens, reached only by link, are left out.
function ownedPlantings(executor: Executor, userId: string, selection: StatisticsSelection) {
  return executor
    .select({
      id: planting.id,
      cropName: planting.cropName,
      crop: sql<string>`lower(btrim(${planting.cropName}))`.as("crop"),
      gardenId: sql<string>`${garden.id}`.as("garden_id"),
      plantedAt: planting.plantedAt,
      // "Basil (Genovese), Bed A, Back yard": the crop first, then where it grows.
      label: sql<string>`concat(${planting.cropName},
      case when ${planting.variety} is not null then ' (' || ${planting.variety} || ')' else '' end,
      ', ', ${gardenBed.name}, ', ', ${garden.name})`.as("label"),
      variety: planting.variety,
      gardenName: sql<string>`${garden.name}`.as("garden_name"),
      bedName: sql<string>`${gardenBed.name}`.as("bed_name"),
      searchText:
        sql<string>`concat(${planting.cropName}, ' ', ${planting.variety}, ' ', ${garden.name}, ' ', ${gardenBed.name})`.as(
          "search_text",
        ),
    })
    .from(planting)
    .innerJoin(gardenBed, eq(planting.gardenBedId, gardenBed.id))
    .innerJoin(garden, eq(gardenBed.gardenId, garden.id))
    .where(
      and(
        inArray(garden.id, visibleGardenIds(executor, userId)),
        selection.gardenId ? eq(garden.id, selection.gardenId) : undefined,
        selection.crop
          ? eq(sql`lower(btrim(${planting.cropName}))`, selection.crop.trim().toLowerCase())
          : undefined,
        selection.plantingIds ? inArray(planting.id, selection.plantingIds) : undefined,
      ),
    )
    .as("statistics_plantings");
}

export async function checkStatisticsSelection(
  executor: Executor,
  userId: string,
  selection: StatisticsSelection,
) {
  if (selection.gardenId) {
    const [ownedGarden] = await executor
      .select({ id: garden.id })
      .from(garden)
      .where(
        and(
          eq(garden.id, selection.gardenId),
          inArray(garden.id, visibleGardenIds(executor, userId)),
        ),
      )
      .limit(1);
    if (!ownedGarden) {
      throw httpError(404, "Garden not found.");
    }
  }
  if (selection.plantingIds) {
    const owned = ownedPlantings(executor, userId, { plantingIds: selection.plantingIds });
    const ownedRows = await executor.select({ id: owned.id }).from(owned);
    if (ownedRows.length !== selection.plantingIds.length) {
      throw httpError(404, "Planting not found.");
    }
    const matching = ownedPlantings(executor, userId, selection);
    const matchingRows = await executor.select({ id: matching.id }).from(matching);
    if (matchingRows.length !== selection.plantingIds.length) {
      throw httpError(400, "Selected plantings must match the garden and crop.");
    }
  }
}

export async function statisticsChoices(
  executor: Executor,
  userId: string,
  kind: "gardens" | "crops" | "plantings",
  selection: StatisticsSelection,
  searchText: string,
  after: string,
  limit: number,
): Promise<Choice[]> {
  const searchPattern = `%${searchText.replace(/[\\%_]/g, "\\$&")}%`;
  if (kind === "gardens") {
    // An organization garden says whose it is, so two "School garden"s can be told apart.
    return executor
      .select({ id: garden.id, label: garden.name, detail: organization.name })
      .from(garden)
      .leftJoin(organization, eq(organization.id, garden.organizationId))
      .where(
        and(
          inArray(garden.id, visibleGardenIds(executor, userId)),
          ilike(garden.name, searchPattern),
          after ? gt(garden.id, after) : undefined,
        ),
      )
      .orderBy(asc(garden.id))
      .limit(limit);
  }
  if (kind === "crops") {
    const owned = ownedPlantings(executor, userId, { gardenId: selection.gardenId });
    return executor
      .select({ id: owned.crop, label: min(sql<string>`btrim(${owned.cropName})`).mapWith(String) })
      .from(owned)
      .where(and(ilike(owned.cropName, searchPattern), after ? gt(owned.crop, after) : undefined))
      .groupBy(owned.crop)
      .orderBy(asc(owned.crop))
      .limit(limit);
  }

  const owned = ownedPlantings(executor, userId, selection);
  // A scalar subquery keeps cursor lookup inside the same ownership scope and SQL statement.
  const cursorDate = after
    ? executor.select({ plantedAt: owned.plantedAt }).from(owned).where(eq(owned.id, after))
    : undefined;
  const rows = await executor
    .select({
      id: owned.id,
      label: owned.label,
      crop: owned.crop,
      gardenId: owned.gardenId,
      plantedAt: owned.plantedAt,
      cropName: owned.cropName,
      variety: owned.variety,
      gardenName: owned.gardenName,
      bedName: owned.bedName,
    })
    .from(owned)
    .where(
      and(
        ilike(owned.searchText, searchPattern),
        cursorDate
          ? or(
              lt(owned.plantedAt, cursorDate),
              and(eq(owned.plantedAt, cursorDate), lt(owned.id, after)),
            )
          : undefined,
      ),
    )
    .orderBy(desc(owned.plantedAt), desc(owned.id))
    .limit(limit);
  return rows.map((row) => ({ ...row, plantedAt: row.plantedAt.toISOString() }));
}

export async function selectedPlantings(
  executor: Executor,
  userId: string,
  selection: StatisticsSelection,
) {
  const owned = ownedPlantings(executor, userId, selection);
  return executor
    .select({ id: owned.id, crop: owned.crop, label: owned.label })
    .from(owned)
    .orderBy(desc(owned.plantedAt), asc(owned.id));
}

// The garden each planting grows in, for working out what the caller may do on it.
export async function plantingGardens(executor: Executor, plantingIds: string[]) {
  if (plantingIds.length === 0) return [];
  return executor
    .select({
      plantingId: planting.id,
      id: garden.id,
      ownerUserId: garden.ownerUserId,
      organizationId: garden.organizationId,
      isPublic: garden.isPublic,
    })
    .from(planting)
    .innerJoin(gardenBed, eq(planting.gardenBedId, gardenBed.id))
    .innerJoin(garden, eq(gardenBed.gardenId, garden.id))
    .where(inArray(planting.id, plantingIds));
}

export async function measurementOptions(
  executor: Executor,
  userId: string,
  selection: StatisticsSelection,
) {
  const owned = ownedPlantings(executor, userId, selection);
  const metric = sql<string>`lower(btrim(${observationMeasurement.metricName}))`;
  const unit = sql<string>`btrim(${observationMeasurement.unit})`;
  return executor
    .select({
      metric,
      label: min(sql<string>`btrim(${observationMeasurement.metricName})`).mapWith(String),
      unit,
      count: count(),
    })
    .from(owned)
    .innerJoin(growthObservation, eq(growthObservation.plantingId, owned.id))
    .innerJoin(
      observationMeasurement,
      eq(observationMeasurement.growthObservationId, growthObservation.id),
    )
    .groupBy(metric, unit)
    .orderBy(asc(metric), asc(unit));
}

export async function harvestUnits(executor: Executor, userId: string, query: StatisticsQuery) {
  const owned = ownedPlantings(executor, userId, query);
  const unit = sql<string>`btrim(${harvest.yieldUnit})`;
  const harvestDate = sql<string>`(${harvest.harvestedAt} at time zone 'UTC')::date`;
  return executor
    .select({
      unit,
      count: count(),
      periodCount:
        sql<number>`count(*) filter(where ${between(harvestDate, query.from, query.to)})`.mapWith(
          Number,
        ),
    })
    .from(owned)
    .innerJoin(harvest, eq(harvest.plantingId, owned.id))
    .groupBy(unit)
    .orderBy(asc(unit));
}

// PostgreSQL numeric arithmetic preserves decimal precision. CASE is only a scalar expression;
// selection, joins, authorization and grouping are composed with Drizzle.
function convertedQuantity(unitColumn: SQLWrapper, valueColumn: SQLWrapper, target: string) {
  const targetUnit = unitKey(target);
  const targetSpec = unitSpec(targetUnit);
  if (!targetSpec) {
    return sql<
      string | null
    >`case when btrim(${unitColumn})=${targetUnit} then ${valueColumn} else null end`;
  }
  const branches = Object.entries(standardUnits)
    .filter(([sourceUnit]) => compatibleUnits(sourceUnit, targetUnit))
    .map(
      ([sourceUnit, spec]) => sql`when lower(btrim(${unitColumn}))=${sourceUnit}
      then ${valueColumn}*${spec.factor}::numeric/${targetSpec.factor}::numeric`,
    );
  return sql<string | null>`case ${sql.join(branches, sql` `)} else null end`;
}

function dateBucket(date: SQLWrapper, weekly: boolean) {
  if (weekly) {
    return sql<string>`(date_trunc('week',${date}::timestamp+interval '1 day')-interval '1 day')::date`;
  }
  return sql<string>`${date}::date`;
}

export type GrowthRow = {
  plantingId: string;
  date: string;
  observedAt: string;
  observationId: string;
  value: string;
  change: string;
  count: number;
};
export async function growthDataset(
  executor: Executor,
  userId: string,
  query: StatisticsQuery,
  metric: string,
  unit: string,
  weekly: boolean,
): Promise<GrowthRow[]> {
  const owned = ownedPlantings(executor, userId, query);
  const localDate = sql<string>`(${growthObservation.observedAt} at time zone ${query.timeZone})::date`;
  const source = executor
    .select({
      plantingId: sql<string>`${owned.id}`.as("planting_id"),
      observationId: sql<string>`${growthObservation.id}`.as("observation_id"),
      measurementId: sql<string>`${observationMeasurement.id}`.as("measurement_id"),
      observedAt: growthObservation.observedAt,
      day: localDate.as("day"),
      bucket: dateBucket(localDate, weekly).as("bucket"),
      value: convertedQuantity(observationMeasurement.unit, observationMeasurement.value, unit).as(
        "value",
      ),
    })
    .from(owned)
    .innerJoin(growthObservation, eq(growthObservation.plantingId, owned.id))
    .innerJoin(
      observationMeasurement,
      eq(observationMeasurement.growthObservationId, growthObservation.id),
    )
    .where(
      and(
        eq(sql`lower(btrim(${observationMeasurement.metricName}))`, metric.trim().toLowerCase()),
        between(localDate, query.from, query.to),
      ),
    )
    .as("statistics_growth_source");

  // Rank compatible measurements independently for each planting and Sunday/day bucket.
  const ranked = executor
    .select({
      plantingId: source.plantingId,
      observationId: source.observationId,
      measurementId: source.measurementId,
      observedAt: source.observedAt,
      day: source.day,
      value: source.value,
      rank: sql<number>`row_number() over(partition by ${source.plantingId},${source.bucket}
      order by ${source.observedAt} desc,${source.observationId} desc,${source.measurementId} desc)`.as(
        "rank",
      ),
      count: sql<number>`count(*) over(partition by ${source.plantingId},${source.bucket})`
        .mapWith(Number)
        .as("count"),
    })
    .from(source)
    .where(isNotNull(source.value))
    .as("statistics_growth_ranked");

  return executor
    .select({
      plantingId: ranked.plantingId,
      date: sql<string>`${ranked.day}::text`,
      observedAt: sql<string>`to_char(${ranked.observedAt} at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
      observationId: ranked.observationId,
      value: sql<string>`${ranked.value}::text`,
      change: sql<string>`(${ranked.value}-first_value(${ranked.value}) over(partition by ${ranked.plantingId}
      order by ${ranked.observedAt},${ranked.observationId},${ranked.measurementId}))::text`,
      count: ranked.count,
    })
    .from(ranked)
    .where(eq(ranked.rank, 1))
    .orderBy(asc(ranked.observedAt), asc(ranked.observationId), asc(ranked.measurementId));
}

export async function excludedMeasurements(
  executor: Executor,
  userId: string,
  query: StatisticsQuery,
  metric: string,
  unit: string,
) {
  const owned = ownedPlantings(executor, userId, query);
  const localDate = sql<string>`(${growthObservation.observedAt} at time zone ${query.timeZone})::date`;
  const [result] = await executor
    .select({ count: count() })
    .from(owned)
    .innerJoin(growthObservation, eq(growthObservation.plantingId, owned.id))
    .innerJoin(
      observationMeasurement,
      eq(observationMeasurement.growthObservationId, growthObservation.id),
    )
    .where(
      and(
        eq(sql`lower(btrim(${observationMeasurement.metricName}))`, metric.trim().toLowerCase()),
        between(localDate, query.from, query.to),
        isNull(convertedQuantity(observationMeasurement.unit, observationMeasurement.value, unit)),
      ),
    );
  return result?.count ?? 0;
}

export type HarvestRow = {
  date: string;
  endDate: string;
  value: string;
  cumulative: string;
  count: number;
  excluded: number;
};
export async function harvestDataset(
  executor: Executor,
  userId: string,
  query: StatisticsQuery,
  unit: string,
  weekly: boolean,
): Promise<HarvestRow[]> {
  const owned = ownedPlantings(executor, userId, query);
  const harvestDate = sql<string>`(${harvest.harvestedAt} at time zone 'UTC')::date`;
  const amounts = executor
    .select({
      bucket: dateBucket(harvestDate, weekly).as("bucket"),
      value: convertedQuantity(harvest.yieldUnit, harvest.yieldQuantity, unit).as("value"),
    })
    .from(owned)
    .innerJoin(harvest, eq(harvest.plantingId, owned.id))
    .where(between(harvestDate, query.from, query.to))
    .as("statistics_harvest_amounts");

  const totals = executor
    .select({
      bucket: amounts.bucket,
      value: sum(amounts.value).as("value"),
      count: count(amounts.value).as("count"),
      excluded: sql<number>`count(*) filter(where ${isNull(amounts.value)})`
        .mapWith(Number)
        .as("excluded"),
    })
    .from(amounts)
    .groupBy(amounts.bucket)
    .as("statistics_harvest_totals");

  const firstBucket = dateBucket(sql`${query.from}::date`, weekly);
  const step = weekly ? "7 days" : "1 day";
  // A set-returning scalar expression supplies missing dates without loading histories in JS.
  const buckets = executor
    .select({
      day: sql<string>`statistics_day::date`.as("day"),
    })
    .from(
      sql`generate_series(${firstBucket}::timestamp,${query.to}::date::timestamp,${step}::interval) as statistics_day`,
    )
    .as("statistics_buckets");

  return executor
    .select({
      date: sql<string>`greatest(${buckets.day},${query.from}::date)::text`,
      endDate: sql<string>`least(${buckets.day}+${weekly ? 6 : 0}::int,${query.to}::date)::text`,
      value: sql<string>`coalesce(${totals.value},0)::text`,
      cumulative: sql<string>`sum(coalesce(${totals.value},0)) over(order by ${buckets.day})::text`,
      count: sql<number>`coalesce(${totals.count},0)`.mapWith(Number),
      excluded: sql<number>`coalesce(${totals.excluded},0)`.mapWith(Number),
    })
    .from(buckets)
    .leftJoin(totals, eq(totals.bucket, buckets.day))
    .orderBy(asc(buckets.day));
}
