import { and, desc, eq, getTableColumns, inArray } from "drizzle-orm";
import {
  gardenBed,
  growthObservation,
  observationMeasurement,
  photo,
  planting,
  storedFile,
} from "../db/schema/index.js";
import type { Executor } from "./executor.js";
import { afterCursor, createdAtText, toPage, type PageCursor } from "./keysetPage.js";

export type NewMeasurement = { metricName: string; value: string; unit: string };

export type NewObservation = {
  plantingId: string;
  observedAt: Date;
  notes?: string | null;
  recordedByUserId: string;
  measurements: NewMeasurement[];
};

// What a measurement looks like in a response. The observation it belongs to is the one around it.
const measurementColumns = {
  id: observationMeasurement.id,
  metricName: observationMeasurement.metricName,
  value: observationMeasurement.value,
  unit: observationMeasurement.unit,
};

export type Measurement = { id: string; metricName: string; value: string; unit: string };

// Saves the observation and its measurements. The caller runs this in a transaction, so a
// measurement the database refuses leaves no observation behind.
export async function insertObservation(executor: Executor, input: NewObservation) {
  const { measurements, ...observation } = input;
  const [created] = await executor.insert(growthObservation).values(observation).returning();
  if (!created) throw new Error("Failed to create growth observation");
  const saved =
    measurements.length === 0
      ? []
      : await executor
          .insert(observationMeasurement)
          .values(measurements.map((m) => ({ ...m, growthObservationId: created.id })))
          .returning(measurementColumns);
  return { ...created, measurements: saved.sort(byDisplayOrder) };
}

// What changing an observation may set. Its measurements are replaced separately.
export type ObservationChanges = { observedAt?: Date; notes?: string | null };

// Saves the changes and marks the observation as changed now, even when only its measurements
// changed, so updatedAt always says when it was last edited.
export async function updateObservation(
  executor: Executor,
  observationId: string,
  changes: ObservationChanges,
) {
  const [updated] = await executor
    .update(growthObservation)
    .set({ ...changes, updatedAt: new Date() })
    .where(eq(growthObservation.id, observationId))
    .returning();
  return updated;
}

// Replaces an observation's measurements with these, in their display order.
export async function replaceMeasurements(
  executor: Executor,
  observationId: string,
  measurements: NewMeasurement[],
) {
  await executor
    .delete(observationMeasurement)
    .where(eq(observationMeasurement.growthObservationId, observationId));
  if (measurements.length === 0) return [];
  const saved = await executor
    .insert(observationMeasurement)
    .values(measurements.map((m) => ({ ...m, growthObservationId: observationId })))
    .returning(measurementColumns);
  return saved.sort(byDisplayOrder);
}

// The stored files of an observation's photos, so they can be removed with it.
export async function listFilesOfObservation(executor: Executor, observationId: string) {
  return executor
    .select({ id: storedFile.id, storageObjectKey: storedFile.storageObjectKey })
    .from(photo)
    .innerJoin(storedFile, eq(photo.storedFileId, storedFile.id))
    .where(eq(photo.growthObservationId, observationId));
}

// Deleting the observation deletes its measurements and photos. Their stored files are the
// caller's to remove.
export async function removeObservation(executor: Executor, observationId: string) {
  const removed = await executor
    .delete(growthObservation)
    .where(eq(growthObservation.id, observationId))
    .returning({ id: growthObservation.id });
  return removed.length > 0;
}

// An observation, with the garden it is in, since access is decided on the garden, and its
// planting's date, which a changed time can't be before.
export async function findObservationWithGarden(executor: Executor, observationId: string) {
  const [found] = await executor
    .select({
      observation: getTableColumns(growthObservation),
      gardenId: gardenBed.gardenId,
      plantedAt: planting.plantedAt,
    })
    .from(growthObservation)
    .innerJoin(planting, eq(growthObservation.plantingId, planting.id))
    .innerJoin(gardenBed, eq(planting.gardenBedId, gardenBed.id))
    .where(eq(growthObservation.id, observationId));
  return found;
}

// A planting's observations, most recently observed first. The page cursor holds observed_at, not
// created_at, because that is the order: an observation can be recorded days after it was made.
export async function listObservationsOfPlanting(
  executor: Executor,
  plantingId: string,
  options: { limit: number; after?: PageCursor },
) {
  const rows = await executor
    .select({
      ...getTableColumns(growthObservation),
      createdAtExact: createdAtText(growthObservation.observedAt),
    })
    .from(growthObservation)
    .where(
      and(
        eq(growthObservation.plantingId, plantingId),
        afterCursor(
          { createdAt: growthObservation.observedAt, id: growthObservation.id },
          options.after,
          "desc",
        ),
      ),
    )
    .orderBy(desc(growthObservation.observedAt), desc(growthObservation.id))
    .limit(options.limit + 1);
  return toPage(rows, options.limit, (row) => row.id);
}

// The measurements of these observations, by observation, each list in display order (see
// byDisplayOrder).
export async function listMeasurementsOf(executor: Executor, observationIds: string[]) {
  const byObservation = new Map<string, Measurement[]>(observationIds.map((id) => [id, []]));
  if (observationIds.length === 0) return byObservation;
  const rows = await executor
    .select({
      ...measurementColumns,
      growthObservationId: observationMeasurement.growthObservationId,
    })
    .from(observationMeasurement)
    .where(inArray(observationMeasurement.growthObservationId, observationIds));
  for (const { growthObservationId, ...measurement } of rows) {
    byObservation.get(growthObservationId)?.push(measurement);
  }
  for (const list of byObservation.values()) list.sort(byDisplayOrder);
  return byObservation;
}

// The app's common measurements, in the order they're shown: sizes, then counts. Any other metric
// comes after them.
const COMMON_METRICS = [
  "height",
  "width",
  "stem width",
  "leaf count",
  "flower count",
  "fruit count",
];

function rank(metricName: string) {
  const index = COMMON_METRICS.indexOf(metricName.trim().toLowerCase());
  return index === -1 ? COMMON_METRICS.length : index;
}

// The common measurements first, in COMMON_METRICS's order, so every observation lines up the same
// way; then the rest by name. Sorted here rather than in SQL, so a new observation and a fetched
// one list their measurements in the same order whatever the database's collation.
function byDisplayOrder(a: Measurement, b: Measurement) {
  const byRank = rank(a.metricName) - rank(b.metricName);
  if (byRank !== 0) return byRank;
  if (a.metricName !== b.metricName) return a.metricName < b.metricName ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
