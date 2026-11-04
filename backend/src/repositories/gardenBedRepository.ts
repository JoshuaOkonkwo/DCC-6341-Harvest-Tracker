import { and, asc, eq, getTableColumns, gt, or } from "drizzle-orm";
import { gardenBed } from "../db/schema/index.js";
import type { Executor } from "./executor.js";
import { afterCursor, createdAtText, toPage, type PageCursor } from "./keysetPage.js";

export type NewGardenBed = {
  gardenId: string;
  name: string;
  description?: string;
  gridRow: number;
  gridColumn: number;
  createdByUserId: string;
};

// A field left out stays as it is; null clears the description. The row and column move the bed to
// another cell, and are given together.
export type GardenBedChanges = {
  name?: string;
  description?: string | null;
  gridRow?: number;
  gridColumn?: number;
};

const POSITION_UNIQUE = "garden_bed_garden_grid_position_unique";

// Whether Postgres refused a write because another bed has the cell. Two people can ask for the same
// empty cell at once, so checking first isn't enough. Drizzle puts the Postgres error on the cause.
export function isGridPositionConflict(error: unknown) {
  const cause = (error as { cause?: { code?: string; constraint_name?: string } }).cause;
  return cause?.code === "23505" && cause.constraint_name === POSITION_UNIQUE;
}

export async function insertGardenBed(executor: Executor, input: NewGardenBed) {
  const [created] = await executor.insert(gardenBed).values(input).returning();
  if (!created) throw new Error("Failed to create garden bed");
  return created;
}

export async function findGardenBed(executor: Executor, bedId: string) {
  const [found] = await executor.select().from(gardenBed).where(eq(gardenBed.id, bedId));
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

// The bed in a cell of the garden's grid, if there is one.
export async function findBedAtPosition(
  executor: Executor,
  gardenId: string,
  position: { row: number; column: number },
) {
  const [found] = await executor
    .select({ id: gardenBed.id })
    .from(gardenBed)
    .where(
      and(
        eq(gardenBed.gardenId, gardenId),
        eq(gardenBed.gridRow, position.row),
        eq(gardenBed.gridColumn, position.column),
      ),
    );
  return found;
}

// A bed that would fall outside a grid of this size, if there is one: the oldest such bed.
export async function findBedOutsideGrid(
  executor: Executor,
  gardenId: string,
  size: { rows: number; columns: number },
) {
  const [found] = await executor
    .select({ id: gardenBed.id, name: gardenBed.name })
    .from(gardenBed)
    .where(
      and(
        eq(gardenBed.gardenId, gardenId),
        or(gt(gardenBed.gridRow, size.rows), gt(gardenBed.gridColumn, size.columns)),
      ),
    )
    .orderBy(asc(gardenBed.createdAt), asc(gardenBed.id))
    .limit(1);
  return found;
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
