import { sql, type SQL } from "drizzle-orm";
import type { Executor } from "./executor.js";
import {
  standardUnits,
  unitSpec,
  compatibleUnits,
  unitKey,
  type StatisticsSelection,
  type StatisticsQuery,
} from "../lib/statistics.js";
import { httpError } from "../lib/httpError.js";

// All analytics paths, including selectors, carry the same ownership predicate. The aliases are
// fixed SQL, never user-supplied identifiers.
const joins = sql`from planting p join garden_bed b on b.id=p.garden_bed_id join garden g on g.id=b.garden_id`;
function scope(userId: string, s: StatisticsSelection) {
  return sql`g.owner_user_id=${userId}::uuid
  and (${s.gardenId ?? null}::uuid is null or g.id=${s.gardenId ?? null}::uuid)
  and (${s.crop ?? null}::text is null or lower(btrim(p.crop_name))=lower(btrim(${s.crop ?? null}::text)))
  ${
    s.plantingIds
      ? sql`and p.id in (${sql.join(
          s.plantingIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})`
      : sql``
  }`;
}
export async function checkStatisticsSelection(
  tx: Executor,
  userId: string,
  s: StatisticsSelection,
) {
  if (s.gardenId) {
    const rows = await tx.execute(
      sql`select id from garden where id=${s.gardenId}::uuid and owner_user_id=${userId}::uuid`,
    );
    if (!rows.length) throw httpError(404, "Garden not found.");
  }
  if (s.plantingIds) {
    const rows = await tx.execute(
      sql`select p.id ${joins} where ${scope(userId, { plantingIds: s.plantingIds })}`,
    );
    if (rows.length !== s.plantingIds.length) throw httpError(404, "Planting not found.");
    const matching = await tx.execute(sql`select p.id ${joins} where ${scope(userId, s)}`);
    if (matching.length !== s.plantingIds.length)
      throw httpError(400, "Selected plantings must match the garden and crop.");
  }
}
export type Choice = {
  id: string;
  label: string;
  crop?: string;
  gardenId?: string;
  plantedAt?: string;
};
export async function statisticsChoices(
  tx: Executor,
  userId: string,
  kind: "gardens" | "crops" | "plantings",
  s: StatisticsSelection,
  q: string,
  after: string,
  limit: number,
): Promise<Choice[]> {
  const search = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  if (kind === "gardens")
    return await tx.execute<Choice>(
      sql`select id::text as id,name as label from garden where owner_user_id=${userId}::uuid and name ilike ${search} and id::text>${after} order by id limit ${limit}`,
    );
  if (kind === "crops")
    return await tx.execute<Choice>(
      sql`select lower(btrim(p.crop_name)) as id,min(btrim(p.crop_name)) as label ${joins} where ${scope(userId, { gardenId: s.gardenId })} and p.crop_name ilike ${search} and lower(btrim(p.crop_name))>${after} group by lower(btrim(p.crop_name)) order by lower(btrim(p.crop_name)) limit ${limit}`,
    );
  return await tx.execute<Choice>(
    sql`select p.id::text as id, concat(p.crop_name,case when p.variety is not null then ' / '||p.variety else '' end,' / ',g.name,' / ',b.name,' / ',to_char(p.planted_at at time zone 'UTC','YYYY-MM-DD')) as label, lower(btrim(p.crop_name)) as crop,g.id::text as "gardenId",p.planted_at::text as "plantedAt" ${joins} where ${scope(userId, s)} and concat(p.crop_name,' ',p.variety,' ',g.name,' ',b.name) ilike ${search} ${after ? sql`and (p.planted_at,p.id)<(select planted_at,id from planting where id=${after}::uuid)` : sql``} order by p.planted_at desc,p.id desc limit ${limit}`,
  );
}
export async function selectedPlantings(tx: Executor, userId: string, s: StatisticsSelection) {
  return await tx.execute<Choice>(
    sql`select p.id::text as id,lower(btrim(p.crop_name)) as crop,concat(p.crop_name,case when p.variety is not null then ' / '||p.variety else '' end,' / ',g.name,' / ',b.name,' / ',to_char(p.planted_at at time zone 'UTC','YYYY-MM-DD')) as label ${joins} where ${scope(userId, s)} order by p.planted_at desc,p.id`,
  );
}
export async function measurementOptions(tx: Executor, userId: string, s: StatisticsSelection) {
  return await tx.execute<{ metric: string; label: string; unit: string; count: number }>(
    sql`select lower(btrim(m.metric_name)) as metric,min(btrim(m.metric_name)) as label,btrim(m.unit) as unit,count(*)::int as count ${joins} join growth_observation o on o.planting_id=p.id join observation_measurement m on m.growth_observation_id=o.id where ${scope(userId, s)} group by lower(btrim(m.metric_name)),btrim(m.unit) order by metric,unit`,
  );
}
export async function harvestUnits(tx: Executor, userId: string, s: StatisticsSelection) {
  return await tx.execute<{ unit: string; count: number }>(
    sql`select btrim(h.yield_unit) as unit,count(*)::int as count ${joins} join harvest h on h.planting_id=p.id where ${scope(userId, s)} group by btrim(h.yield_unit) order by unit`,
  );
}
function conversion(column: SQL, value: SQL, target: string) {
  const unit = unitKey(target),
    spec = unitSpec(unit);
  if (!spec) return sql`case when btrim(${column})=${unit} then ${value} else null end`;
  const branches = Object.entries(standardUnits)
    .filter(([source]) => compatibleUnits(source, unit))
    .map(
      ([source, definition]) =>
        sql`when lower(btrim(${column}))=${source} then ${value}*${definition.factor}::numeric/${spec.factor}::numeric`,
    );
  return sql`case ${sql.join(branches, sql` `)} else null end`;
}
function dateBucket(column: SQL, weekly: boolean) {
  return weekly
    ? sql`(date_trunc('week',${column}::timestamp+interval '1 day')-interval '1 day')::date`
    : sql`${column}::date`;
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
  tx: Executor,
  userId: string,
  s: StatisticsQuery,
  metric: string,
  unit: string,
  weekly: boolean,
) {
  const local = sql`(o.observed_at at time zone ${s.timeZone})::date`;
  const bucket = dateBucket(local, weekly);
  return await tx.execute<GrowthRow>(sql`with source as (
 select p.id as planting_id,o.id as observation_id,m.id as measurement_id,o.observed_at,${local} as day,${bucket} as bucket,
 ${conversion(sql`m.unit`, sql`m.value`, unit)} as value
 ${joins} join growth_observation o on o.planting_id=p.id join observation_measurement m on m.growth_observation_id=o.id
 where ${scope(userId, s)} and lower(btrim(m.metric_name))=lower(btrim(${metric})) and ${local} between ${s.from}::date and ${s.to}::date
 ), ranked as (select *,row_number() over(partition by planting_id,bucket order by observed_at desc,observation_id desc,measurement_id desc) as rank,count(*) over(partition by planting_id,bucket)::int as count from source where value is not null)
 select planting_id::text as "plantingId",day::text as date,to_char(observed_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "observedAt",observation_id::text as "observationId",value::text as value,(value-first_value(value) over(partition by planting_id order by observed_at,observation_id,measurement_id))::text as change,count from ranked where rank=1 order by observed_at,observation_id,measurement_id`);
}
export async function excludedMeasurements(
  tx: Executor,
  userId: string,
  s: StatisticsQuery,
  metric: string,
  unit: string,
) {
  const rows = await tx.execute<{ count: number }>(
    sql`select count(*)::int as count ${joins} join growth_observation o on o.planting_id=p.id join observation_measurement m on m.growth_observation_id=o.id where ${scope(userId, s)} and lower(btrim(m.metric_name))=lower(btrim(${metric})) and (o.observed_at at time zone ${s.timeZone})::date between ${s.from}::date and ${s.to}::date and ${conversion(sql`m.unit`, sql`m.value`, unit)} is null`,
  );
  return rows[0]?.count ?? 0;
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
  tx: Executor,
  userId: string,
  s: StatisticsQuery,
  unit: string,
  weekly: boolean,
) {
  const date = sql`(h.harvested_at at time zone 'UTC')::date`,
    bucket = dateBucket(date, weekly);
  const start = dateBucket(sql`${s.from}::date`, weekly),
    step = weekly ? "7 days" : "1 day";
  return await tx.execute<HarvestRow>(sql`with amounts as (
 select ${bucket} as bucket,${conversion(sql`h.yield_unit`, sql`h.yield_quantity`, unit)} as value ${joins} join harvest h on h.planting_id=p.id where ${scope(userId, s)} and ${date} between ${s.from}::date and ${s.to}::date
 ), totals as (select bucket,sum(value) as value,count(value)::int as count,count(*) filter(where value is null)::int as excluded from amounts group by bucket), buckets as (select generate_series(${start}::timestamp,${s.to}::date::timestamp,${step}::interval)::date as day)
 select greatest(day,${s.from}::date)::text as date,least(day+(${weekly ? 6 : 0})::int,${s.to}::date)::text as "endDate",coalesce(value,0)::text as value,sum(coalesce(value,0)) over(order by day)::text as cumulative,coalesce(count,0)::int as count,coalesce(excluded,0)::int as excluded from buckets left join totals on totals.bucket=buckets.day order by day`);
}
