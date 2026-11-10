import { and, asc, eq, getTableColumns } from "drizzle-orm";
import { gardenBed } from "../db/schema/index.js";
import type { Executor } from "./executor.js";
import { afterCursor, createdAtText, toPage, type PageCursor } from "./keysetPage.js";

export type NewGardenBed = {
  gardenId: string;
  name: string;
  description?: string;
  gridRows: number;
  gridColumns: number;
  createdByUserId: string;
};

// A field left out stays as it is; null clears the description.
export type GardenBedChanges = {
  name?: string;
  description?: string | null;
  gridRows?: number;
  gridColumns?: number;
};

export async function insertGardenBed(executor: Executor, input: NewGardenBed) {
  const [created] = await executor.insert(gardenBed).values(input).returning();
  if (!created) throw new Error("Failed to create garden bed");
  return created;
}

// lock holds the bed row until the transaction ends. A change to the bed's size, and moving plantings
// around in bulk, take "update"; placing one planting takes "share". So a planting can't land in a
// cell a resize just removed. Call it inside a transaction.
export async function findGardenBed(executor: Executor, bedId: string, lock?: "update" | "share") {
  const query = executor.select().from(gardenBed).where(eq(gardenBed.id, bedId));
  const [found] = lock ? await query.for(lock) : await query;
  return found;
}

export async function findGardenBedByQrIdentifier(executor: Executor, qrIdentifier: string) {
  const [found] = await executor
    .select()
    .from(gardenBed)
    .where(eq(gardenBed.qrIdentifier, qrIdentifier));
  return found;
}

// A garden's beds, oldest first.
export async function listBedsInGarden(
  executor: Executor,
  gardenId: string,
  options: { limit: number; after?: PageCursor },
) {
  const rows = await executor
    .select({ ...getTableColumns(gardenBed), createdAtExact: createdAtText(gardenBed.createdAt) })
    .from(gardenBed)
    .where(
      and(
        eq(gardenBed.gardenId, gardenId),
        afterCursor({ createdAt: gardenBed.createdAt, id: gardenBed.id }, options.after, "asc"),
      ),
    )
    .orderBy(asc(gardenBed.createdAt), asc(gardenBed.id))
    .limit(options.limit + 1);
  return toPage(rows, options.limit, (row) => row.id);
}

export async function patchGardenBed(executor: Executor, bedId: string, changes: GardenBedChanges) {
  const [updated] = await executor
    .update(gardenBed)
    .set(changes)
    .where(eq(gardenBed.id, bedId))
    .returning();
  return updated;
}

// Returns whether there was a bed to delete.
export async function removeGardenBed(executor: Executor, bedId: string) {
  const deleted = await executor
    .delete(gardenBed)
    .where(eq(gardenBed.id, bedId))
    .returning({ id: gardenBed.id });
  return deleted.length > 0;
}
