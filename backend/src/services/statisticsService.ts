import { z } from "zod";
import type { StatisticsChart, StatisticsPoint } from "../../../shared/statistics.js";
import {
  bucketSize,
  bucketStart,
  dayAfter,
  unitChoices,
  mostRecordedUnit,
  unitKey,
  unitSpec,
  type StatisticsQuery,
  type StatisticsSelection,
} from "../lib/statistics.js";
import { httpError } from "../lib/httpError.js";
import { compareMetricNames } from "../lib/metricOrder.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import * as repository from "../repositories/statisticsRepository.js";
import { capabilitiesOnGarden } from "./gardenAccess.js";
const readOnly = { isolationLevel: "repeatable read", accessMode: "read only" } as const;

export async function listStatisticsChoices(
  userId: string,
  kind: "gardens" | "crops" | "plantings",
  selection: StatisticsSelection,
  page: { limit: number; cursor?: string; q?: string },
) {
  return inTransaction(async (tx) => {
    await repository.checkStatisticsSelection(tx, userId, selection);
    let after = "";
    if (page.cursor) {
      try {
        const cursor = JSON.parse(Buffer.from(page.cursor, "base64url").toString());
        if (
          cursor.kind !== kind ||
          cursor.scope !== JSON.stringify(selection) ||
          cursor.q !== (page.q ?? "") ||
          typeof cursor.after !== "string"
        ) {
          throw new Error();
        }
        after = cursor.after;
        if (kind !== "crops" && !z.uuid().safeParse(after).success) {
          throw new Error();
        }
      } catch {
        throw httpError(400, "Invalid cursor.");
      }
    }
    const rows = await repository.statisticsChoices(
      tx,
      userId,
      kind,
      selection,
      page.q ?? "",
      after,
      page.limit + 1,
    );
    const items = rows.slice(0, page.limit);
    return {
      items,
      nextCursor:
        rows.length > page.limit
          ? Buffer.from(
              JSON.stringify({
                kind,
                scope: JSON.stringify(selection),
                q: page.q ?? "",
                after: items.at(-1)!.id,
              }),
            ).toString("base64url")
          : null,
    };
  }, readOnly);
}
export async function getStatistics(
  userId: string,
  kind: "growth" | "harvests",
  query: StatisticsQuery,
): Promise<StatisticsChart> {
  return inTransaction(async (tx) => {
    await repository.checkStatisticsSelection(tx, userId, query);
    if (kind === "growth" && !query.plantingIds) {
      throw httpError(400, "Choose one to three plantings.");
    }
    const selected = kind === "growth" ? await repository.selectedPlantings(tx, userId, query) : [];
    if (new Set(selected.map((p) => p.crop)).size > 1) {
      throw httpError(400, "Compare plantings of one crop at a time.");
    }
    const bucket = bucketSize(query.from, query.to);
    const filters = { ...query, plantingIds: query.plantingIds?.join(",") };
    const chart: StatisticsChart = {
      kind,
      filters,
      bucket,
      metric: null,
      unit: null,
      metrics: [],
      units: [],
      series: [],
      total: "0",
      recordCount: 0,
      excludedCount: 0,
      plantings: await recordingRights(tx, userId, query.plantingIds ?? []),
    };
    let units: { unit: string; count: number }[];
    let preferredUnit: string | undefined;
    if (kind === "growth") {
      const rows = await repository.measurementOptions(tx, userId, query);
      // In the order the observation form offers them, so both screens list measurements alike.
      chart.metrics = [
        ...new Map(rows.map((row) => [row.metric, { id: row.metric, label: row.label }])).values(),
      ].sort((a, b) => compareMetricNames(a.id, b.id));
      chart.metric =
        query.metric?.toLowerCase() ??
        (chart.metrics.some((m) => m.id === "height") ? "height" : (chart.metrics[0]?.id ?? null));
      if (query.metric && !chart.metrics.some((m) => m.id === chart.metric)) {
        throw httpError(400, "Choose an available measurement.");
      }
      units = rows.filter((row) => row.metric === chart.metric);
    } else {
      const recordedUnits = await repository.harvestUnits(tx, userId, query);
      units = recordedUnits.filter((record) => unitSpec(unitKey(record.unit))?.kind === "weight");
      preferredUnit = mostRecordedUnit(units);
      chart.excludedCount = recordedUnits
        .filter((record) => unitSpec(unitKey(record.unit))?.kind !== "weight")
        .reduce((total, record) => total + record.periodCount, 0);
    }
    chart.units = unitChoices(units, preferredUnit);
    chart.unit = query.unit ? unitKey(query.unit) : (chart.units[0] ?? null);
    if (query.unit && !chart.units.includes(chart.unit!)) {
      throw httpError(400, "Choose an available compatible unit.");
    }
    if (!chart.unit) {
      return chart;
    }
    chart.filters = { ...filters, metric: chart.metric ?? undefined, unit: chart.unit };
    if (kind === "harvests") {
      const rows = await repository.harvestDataset(
        tx,
        userId,
        query,
        chart.unit,
        bucket === "week",
      );
      chart.series = [
        {
          id: "harvests",
          label: "Harvested",
          points: rows.map(({ excluded: _excluded, ...point }) => point),
          latest: rows.at(-1)?.cumulative ?? "0",
          change: null,
        },
      ];
      chart.total = rows.at(-1)?.cumulative ?? "0";
      chart.recordCount = rows.reduce((sum, row) => sum + row.count, 0);
      chart.excludedCount = rows.reduce((sum, row) => sum + row.excluded, 0);
    } else {
      const rows = await repository.growthDataset(
        tx,
        userId,
        query,
        chart.metric!,
        chart.unit,
        bucket === "week",
      );
      chart.excludedCount = await repository.excludedMeasurements(
        tx,
        userId,
        query,
        chart.metric!,
        chart.unit,
      );
      chart.series = selected.map((planting) => {
        const measurements = rows.filter((row) => row.plantingId === planting.id);
        const points: StatisticsPoint[] = measurements.map((row) => ({
          date: row.date,
          endDate:
            bucket === "week"
              ? [dayAfter(bucketStart(row.date, bucket), 6), query.to].sort()[0]!
              : row.date,
          value: row.value,
          count: row.count,
          observationId: row.observationId,
          observedAt: row.observedAt,
        }));
        return {
          id: planting.id,
          label: planting.label,
          points,
          latest: measurements.at(-1)?.value ?? null,
          change: measurements.length > 1 ? measurements.at(-1)!.change : null,
        };
      });
      chart.recordCount = rows.reduce((sum, row) => sum + row.count, 0);
    }
    return chart;
  }, readOnly);
}

// Whether the caller may record a harvest or an observation on each charted planting, so the app
// offers those shortcuts only where saving would work. Statistics include organization gardens
// where someone is only a Viewer. Uses the same rule as recording does (capabilitiesOnGarden).
async function recordingRights(tx: Executor, userId: string, plantingIds: string[]) {
  const rows = await repository.plantingGardens(tx, plantingIds);
  const byGarden = new Map<string, Promise<string[]>>();
  return Promise.all(
    rows.map(async ({ plantingId, ...target }) => {
      if (!byGarden.has(target.id)) {
        byGarden.set(target.id, capabilitiesOnGarden(tx, target, userId));
      }
      const capabilities = await byGarden.get(target.id)!;
      return {
        id: plantingId,
        canAddHarvest: capabilities.includes("add_harvest"),
        canAddObservation: capabilities.includes("add_observation"),
      };
    }),
  );
}
