import { and, asc, desc, eq, getTableColumns, inArray } from "drizzle-orm";
import { gardenBed, harvest, photo, planting, storedFile } from "../db/schema/index.js";
import type { Executor } from "./executor.js";
import { afterCursor, createdAtText, toPage, type PageCursor } from "./keysetPage.js";

export type NewHarvest = {
  plantingId: string;
  harvestedAt: Date;
  yieldQuantity: string;
  yieldUnit: string;
  destination?: string | null;
  notes?: string | null;
  recordedByUserId: string;
};

export async function insertHarvest(executor: Executor, input: NewHarvest) {
  const [created] = await executor.insert(harvest).values(input).returning();
  if (!created) throw new Error("Failed to create harvest");
  return created;
}

// What a change to a harvest may set. null clears destination and notes.
export type HarvestChanges = Partial<
  Pick<NewHarvest, "harvestedAt" | "yieldQuantity" | "yieldUnit" | "destination" | "notes">
>;

// A harvest, with the garden it is in, since access is decided on the garden, and its planting's
// date, which a changed harvest date can't be before.
export async function findHarvestWithGarden(executor: Executor, harvestId: string) {
  const [found] = await executor
    .select({
      harvest: getTableColumns(harvest),
      gardenId: gardenBed.gardenId,
      planting: { plantedAt: planting.plantedAt },
    })
    .from(harvest)
    .innerJoin(planting, eq(harvest.plantingId, planting.id))
    .innerJoin(gardenBed, eq(planting.gardenBedId, gardenBed.id))
    .where(eq(harvest.id, harvestId));
  return found;
}

// A planting's harvests, most recently harvested first. The page cursor holds harvested_at, not
// created_at, because that is the order: a harvest can be recorded days after it was picked.
export async function listHarvestsOfPlanting(
  executor: Executor,
  plantingId: string,
  options: { limit: number; after?: PageCursor },
) {
  const rows = await executor
    .select({
      ...getTableColumns(harvest),
      createdAtExact: createdAtText(harvest.harvestedAt),
    })
    .from(harvest)
    .where(
      and(
        eq(harvest.plantingId, plantingId),
        afterCursor({ createdAt: harvest.harvestedAt, id: harvest.id }, options.after, "desc"),
      ),
    )
    .orderBy(desc(harvest.harvestedAt), desc(harvest.id))
    .limit(options.limit + 1);
  return toPage(rows, options.limit, (row) => row.id);
}

export async function updateHarvest(
  executor: Executor,
  harvestId: string,
  changes: HarvestChanges,
) {
  const [updated] = await executor
    .update(harvest)
    .set(changes)
    .where(eq(harvest.id, harvestId))
    .returning();
  return updated;
}

// The stored files of a harvest's photos, so they can be removed with it.
export async function listFilesOfHarvest(executor: Executor, harvestId: string) {
  return executor
    .select({ id: storedFile.id, storageObjectKey: storedFile.storageObjectKey })
    .from(photo)
    .innerJoin(storedFile, eq(photo.storedFileId, storedFile.id))
    .where(eq(photo.harvestId, harvestId));
}

// Deleting the harvest deletes its photos. Their stored files are the caller's to remove.
export async function removeHarvest(executor: Executor, harvestId: string) {
  const removed = await executor
    .delete(harvest)
    .where(eq(harvest.id, harvestId))
    .returning({ id: harvest.id });
  return removed.length > 0;
}

// The planting's earliest harvests, in the order they were harvested (ties by when they were
// recorded), for the harvest stages.
export async function listEarliestHarvests(executor: Executor, plantingId: string, limit: number) {
  return executor
    .select({ harvestedAt: harvest.harvestedAt, recordedByUserId: harvest.recordedByUserId })
    .from(harvest)
    .where(eq(harvest.plantingId, plantingId))
    .orderBy(asc(harvest.harvestedAt), asc(harvest.createdAt), asc(harvest.id))
    .limit(limit);
}

// Serialize harvest mutations per planting so their milestone updates reflect all saved harvests.
export async function lockHarvestPlantings(executor: Executor, plantingIds: string[]) {
  if (!plantingIds.length) return;
  await executor
    .select({ id: planting.id })
    .from(planting)
    .where(inArray(planting.id, plantingIds))
    .orderBy(asc(planting.id))
    .for("update");
}
