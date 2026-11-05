import { readFileSync } from "node:fs";
import { asc, eq, sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { garden, gardenBed } from "../../src/db/schema/index.js";
import { createFixtures } from "./support/fixtures.js";

// Migration 0012 gives a cell to the beds that were made before every bed had to have one. A bed
// can't be made without a cell any more, so the test loosens the table inside a transaction, adds
// beds without one, runs the migration's SQL, and rolls everything back.
const backfill = readFileSync(
  new URL("../../drizzle/0012_backfill-garden-bed-grid-position.sql", import.meta.url),
  "utf8",
)
  .split("--> statement-breakpoint")
  .map((statement) => statement.trim())
  .filter((statement) => statement !== "");

const fixtures = createFixtures();
afterEach(() => fixtures.cleanup());

const ROLL_BACK = new Error("roll back the scratch transaction");

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function inScratchTransaction(run: (tx: Tx) => Promise<void>) {
  try {
    await db.transaction(async (tx) => {
      await tx.execute(sql`alter table garden_bed alter column grid_row drop not null`);
      await tx.execute(sql`alter table garden_bed alter column grid_column drop not null`);
      await tx.execute(
        sql`alter table garden_bed drop constraint if exists garden_bed_grid_position_check`,
      );
      await run(tx);
      throw ROLL_BACK;
    });
  } catch (error) {
    if (error !== ROLL_BACK) throw error;
  }
}

async function runBackfill(tx: Tx) {
  for (const statement of backfill) await tx.execute(sql.raw(statement));
}

// Beds are made one second apart, so "oldest first" is a known order.
async function addBeds(
  tx: Tx,
  gardenId: string,
  userId: string,
  beds: { name: string; cell?: [number, number] }[],
) {
  for (const [index, bed] of beds.entries()) {
    await tx.insert(gardenBed).values({
      gardenId,
      name: bed.name,
      gridRow: bed.cell?.[0],
      gridColumn: bed.cell?.[1],
      createdByUserId: userId,
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, index)),
    } as typeof gardenBed.$inferInsert);
  }
}

async function cellsOf(tx: Tx, gardenId: string) {
  const beds = await tx
    .select()
    .from(gardenBed)
    .where(eq(gardenBed.gardenId, gardenId))
    .orderBy(asc(gardenBed.createdAt));
  return beds.map((bed) => `${bed.name}@${bed.gridRow},${bed.gridColumn}`);
}

async function makeGarden(tx: Tx, userId: string, rows: number, columns: number) {
  const [created] = await tx
    .insert(garden)
    .values({
      ownerUserId: userId,
      name: "Backfill",
      createdByUserId: userId,
      gridRows: rows,
      gridColumns: columns,
    })
    .returning();
  if (!created) throw new Error("Failed to create the test garden");
  return created;
}

describe("the backfill that gives every bed a cell", () => {
  it("puts each positionless bed in the next free cell, oldest first, left to right then top to bottom", async () => {
    const userId = await fixtures.user();

    await inScratchTransaction(async (tx) => {
      const g = await makeGarden(tx, userId, 3, 3);
      await addBeds(tx, g.id, userId, [
        { name: "Placed", cell: [1, 2] },
        { name: "A" },
        { name: "B" },
        { name: "C" },
      ]);

      await runBackfill(tx);

      // (1,2) is taken, so the first free cells are (1,1), (1,3) and (2,1).
      expect(await cellsOf(tx, g.id)).toEqual(["Placed@1,2", "A@1,1", "B@1,3", "C@2,1"]);
    });
  });

  it("leaves beds that already have a cell exactly where they are", async () => {
    const userId = await fixtures.user();

    await inScratchTransaction(async (tx) => {
      const g = await makeGarden(tx, userId, 4, 4);
      await addBeds(tx, g.id, userId, [
        { name: "One", cell: [4, 4] },
        { name: "Two", cell: [2, 3] },
      ]);

      await runBackfill(tx);

      expect(await cellsOf(tx, g.id)).toEqual(["One@4,4", "Two@2,3"]);
    });
  });

  it("adds rows to a garden that runs out of cells, and only as many as it needs", async () => {
    const userId = await fixtures.user();

    await inScratchTransaction(async (tx) => {
      const g = await makeGarden(tx, userId, 1, 2);
      await addBeds(tx, g.id, userId, [
        { name: "A" },
        { name: "B" },
        { name: "C" },
        { name: "D" },
        { name: "E" },
      ]);

      await runBackfill(tx);

      expect(await cellsOf(tx, g.id)).toEqual(["A@1,1", "B@1,2", "C@2,1", "D@2,2", "E@3,1"]);
      const [after] = await tx.select().from(garden).where(eq(garden.id, g.id));
      expect(after).toMatchObject({ gridRows: 3, gridColumns: 2 });
    });
  });

  it("doesn't change the size of a garden whose beds all fit, or that has no beds", async () => {
    const userId = await fixtures.user();

    await inScratchTransaction(async (tx) => {
      const roomy = await makeGarden(tx, userId, 5, 5);
      const empty = await makeGarden(tx, userId, 2, 3);
      await addBeds(tx, roomy.id, userId, [{ name: "A" }, { name: "B" }]);

      await runBackfill(tx);

      const sizes = await tx
        .select({ id: garden.id, rows: garden.gridRows, columns: garden.gridColumns })
        .from(garden)
        .where(sql`${garden.id} in (${roomy.id}, ${empty.id})`);
      expect(sizes.find((size) => size.id === roomy.id)).toMatchObject({ rows: 5, columns: 5 });
      expect(sizes.find((size) => size.id === empty.id)).toMatchObject({ rows: 2, columns: 3 });
    });
  });

  it("keeps each garden's beds apart, so two gardens can use the same cells", async () => {
    const userId = await fixtures.user();

    await inScratchTransaction(async (tx) => {
      const first = await makeGarden(tx, userId, 2, 2);
      const second = await makeGarden(tx, userId, 2, 2);
      await addBeds(tx, first.id, userId, [{ name: "A" }, { name: "B" }]);
      await addBeds(tx, second.id, userId, [{ name: "C" }]);

      await runBackfill(tx);

      expect(await cellsOf(tx, first.id)).toEqual(["A@1,1", "B@1,2"]);
      expect(await cellsOf(tx, second.id)).toEqual(["C@1,1"]);
    });
  });
});
