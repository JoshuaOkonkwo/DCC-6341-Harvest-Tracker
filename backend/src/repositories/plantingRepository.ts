import { and, asc, count, desc, eq, getTableColumns, gt, inArray, ne, or, sql } from "drizzle-orm";
import { gardenBed, planting } from "../db/schema/index.js";
import type { CropCategory, PlantingMethod } from "../lib/growthStages.js";
import type { Executor } from "./executor.js";
import { afterCursor, createdAtText, toPage, type PageCursor } from "./keysetPage.js";

export type NewPlanting = {
  gardenBedId: string;
  cropName: string;
  variety?: string | null;
  cropCategory: CropCategory;
  plantingMethod: PlantingMethod;
  plantedAt: Date;
  initialQuantity: string;
  initialQuantityUnit: string;
  notes?: string | null;
  gridRow: number;
  gridColumn: number;
  createdByUserId: string;
};

// A field left out stays as it is; null clears variety and notes.
export type PlantingChanges = Partial<Omit<NewPlanting, "gardenBedId" | "createdByUserId">> & {
  status?: "active" | "completed";
  endedAt?: Date | null;
};

const POSITION_UNIQUE = "planting_grid_position_unique";

// Whether Postgres refused a write because an unfinished planting already has the cell. Two people
// can ask for the same empty cell at once, so checking first isn't enough. Drizzle puts the Postgres
// error on the cause.
export function isPlantingCellConflict(error: unknown) {
  const cause = (error as { cause?: { code?: string; constraint_name?: string } }).cause;
  return cause?.code === "23505" && cause.constraint_name === POSITION_UNIQUE;
}

const isUnfinished = ne(planting.status, "completed");

// The unfinished planting in a cell of a bed's grid, if there is one.
export async function findPlantingAtCell(
  executor: Executor,
  bedId: string,
  cell: { row: number; column: number },
) {
  const [found] = await executor
    .select({ id: planting.id })
    .from(planting)
    .where(
      and(
        eq(planting.gardenBedId, bedId),
        eq(planting.gridRow, cell.row),
        eq(planting.gridColumn, cell.column),
        isUnfinished,
      ),
    );
  return found;
}

// An unfinished planting that would fall outside a grid of this size, if there is one: the oldest.
export async function findPlantingOutsideGrid(
  executor: Executor,
  bedId: string,
  size: { rows: number; columns: number },
) {
  const [found] = await executor
    .select({ id: planting.id, cropName: planting.cropName })
    .from(planting)
    .where(
      and(
        eq(planting.gardenBedId, bedId),
        isUnfinished,
        or(gt(planting.gridRow, size.rows), gt(planting.gridColumn, size.columns)),
      ),
    )
    .orderBy(asc(planting.createdAt), asc(planting.id))
    .limit(1);
  return found;
}

// The cells held by unfinished plantings in each of these beds, for a picture of how full they are.
export async function listPlantedCells(executor: Executor, bedIds: string[]) {
  if (bedIds.length === 0) return [];
  return executor
    .select({
      gardenBedId: planting.gardenBedId,
      gridRow: planting.gridRow,
      gridColumn: planting.gridColumn,
    })
    .from(planting)
    .where(and(inArray(planting.gardenBedId, bedIds), isUnfinished))
    .orderBy(asc(planting.gridRow), asc(planting.gridColumn));
}

// Locks a planting's row until the transaction ends, so changes that count something of the
// planting's (such as its photos) take turns.
export async function lockPlanting(executor: Executor, plantingId: string) {
  await executor
    .select({ id: planting.id })
    .from(planting)
    .where(eq(planting.id, plantingId))
    .for("update");
}

// A bed's unfinished plantings, which are the ones that hold a cell.
export async function listUnfinishedPlantingsInBed(
  executor: Executor,
  bedId: string,
  lock = false,
) {
  const query = executor
    .select()
    .from(planting)
    .where(and(eq(planting.gardenBedId, bedId), isUnfinished));
  return lock ? query.for("update") : query;
}

// Moves plantings to new cells in one go. Cells are unique while each statement runs, so plantings
// that swap or chain into each other's cells are first parked outside any grid (rows from 100000,
// which no grid reaches), then put in place. Call it inside a transaction.
export async function placePlantings(
  executor: Executor,
  moves: { plantingId: string; row: number; column: number }[],
) {
  for (const [index, move] of moves.entries()) {
    await executor
      .update(planting)
      .set({ gridRow: sql`${100000 + index}`, gridColumn: 1 })
      .where(eq(planting.id, move.plantingId));
  }
  for (const move of moves) {
    await executor
      .update(planting)
      .set({ gridRow: move.row, gridColumn: move.column })
      .where(eq(planting.id, move.plantingId));
  }
}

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
