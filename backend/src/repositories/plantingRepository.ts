import { and, count, desc, eq, getTableColumns, inArray } from "drizzle-orm";
import { gardenBed, planting } from "../db/schema/index.js";
import type { Executor } from "./executor.js";
import { afterCursor, createdAtText, toPage, type PageCursor } from "./keysetPage.js";

export type NewPlanting = {
  gardenBedId: string;
  cropName: string;
  variety?: string | null;
  plantedAt: Date;
  initialQuantity: string;
  initialQuantityUnit: string;
  notes?: string | null;
  createdByUserId: string;
};

// A field left out stays as it is; null clears variety and notes.
export type PlantingChanges = Partial<Omit<NewPlanting, "gardenBedId" | "createdByUserId">>;

export async function insertPlanting(executor: Executor, input: NewPlanting) {
  const [created] = await executor.insert(planting).values(input).returning();
  if (!created) throw new Error("Failed to create planting");
  return created;
}

// A planting, with the garden it is in, since access is decided on the garden.
export async function findPlantingWithGarden(executor: Executor, plantingId: string) {
  const [found] = await executor
    .select({ planting: getTableColumns(planting), gardenId: gardenBed.gardenId })
    .from(planting)
    .innerJoin(gardenBed, eq(planting.gardenBedId, gardenBed.id))
    .where(eq(planting.id, plantingId));
  return found;
}

// A bed's plantings, newest first.
export async function listPlantingsInBed(
  executor: Executor,
  bedId: string,
  options: { limit: number; after?: PageCursor },
) {
  const rows = await executor
    .select({ ...getTableColumns(planting), createdAtExact: createdAtText(planting.createdAt) })
    .from(planting)
    .where(
      and(
        eq(planting.gardenBedId, bedId),
        afterCursor({ createdAt: planting.createdAt, id: planting.id }, options.after, "desc"),
      ),
    )
    .orderBy(desc(planting.createdAt), desc(planting.id))
    .limit(options.limit + 1);
  return toPage(rows, options.limit, (row) => row.id);
}

export async function patchPlanting(
  executor: Executor,
  plantingId: string,
  changes: PlantingChanges,
) {
  const [updated] = await executor
    .update(planting)
    .set(changes)
    .where(eq(planting.id, plantingId))
    .returning();
  return updated;
}

// Returns whether there was a planting to delete. Its photos go with it (ON DELETE CASCADE).
export async function removePlanting(executor: Executor, plantingId: string) {
  const deleted = await executor
    .delete(planting)
    .where(eq(planting.id, plantingId))
    .returning({ id: planting.id });
  return deleted.length > 0;
}

// How often each unit has been used for planting quantities in these gardens, by exact spelling.
export async function countUnitsInGardens(executor: Executor, gardenIds: string[]) {
  if (gardenIds.length === 0) return [];
  return executor
    .select({ unit: planting.initialQuantityUnit, count: count() })
    .from(planting)
    .innerJoin(gardenBed, eq(planting.gardenBedId, gardenBed.id))
    .where(inArray(gardenBed.gardenId, gardenIds))
    .groupBy(planting.initialQuantityUnit);
}
