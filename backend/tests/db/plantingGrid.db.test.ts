import { readFileSync } from "node:fs";
import { and, asc, eq, sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { gardenBed, planting } from "../../src/db/schema/index.js";
import { getGardenBed, updateGardenBed } from "../../src/services/gardenBedService.js";
import { createGarden } from "../../src/services/gardenService.js";
import {
  createPlanting,
  getPlanting,
  movePlantings as savePositions,
  type PlantingPosition,
  updatePlanting,
} from "../../src/services/plantingService.js";
import { addBed } from "./support/beds.js";
import { errorMessage, errorStatus } from "./support/errors.js";
import { createFixtures } from "./support/fixtures.js";

const fixtures = createFixtures();
afterEach(() => fixtures.cleanup());

const TOMATO = {
  cropName: "Tomato",
  cropCategory: "fruiting" as const,
  plantingMethod: "seed" as const,
  plantedAt: "2026-03-15T12:00:00.000Z",
  initialQuantity: "6",
  initialQuantityUnit: "plants",
};

// A personal garden with one bed of the given size, 3 rows by 4 columns unless a test says otherwise.
async function setup(size = { gridRows: 3, gridColumns: 4 }) {
  const ownerId = await fixtures.user("Maya", "Lopez");
  const garden = await createGarden(ownerId, { name: "Back yard" });
  fixtures.trackGarden(garden.id);
  const bed = await addBed(ownerId, garden.id, { name: "Bed A", ...size });
  return { ownerId, garden, bed };
}

function plant(userId: string, bedId: string, row: number, column: number, cropName = "Tomato") {
  return createPlanting(userId, bedId, { ...TOMATO, cropName, gridRow: row, gridColumn: column });
}

async function cellsInBed(bedId: string) {
  const rows = await db
    .select({ id: planting.id, row: planting.gridRow, column: planting.gridColumn })
    .from(planting)
    .where(and(eq(planting.gardenBedId, bedId), sql`${planting.status} <> 'completed'`));
  return new Map(rows.map((r) => [r.id, `${r.row}-${r.column}`]));
}

// Existing scenarios start from the current layout; stale-save tests pass an older snapshot.
async function movePlantings(
  userId: string,
  bedId: string,
  moves: PlantingPosition[],
  expectedPositions?: PlantingPosition[],
) {
  const snapshot =
    expectedPositions ??
    (
      await db
        .select()
        .from(planting)
        .where(and(eq(planting.gardenBedId, bedId), sql`${planting.status} <> 'completed'`))
    ).map((p) => ({ plantingId: p.id, gridRow: p.gridRow, gridColumn: p.gridColumn }));
  return savePositions(userId, bedId, moves, snapshot);
}

describe("a bed's grid", () => {
  it("has the size it was made with", async () => {
    const { bed } = await setup({ gridRows: 2, gridColumns: 7 });

    expect(bed).toMatchObject({ gridRows: 2, gridColumns: 7 });
  });

  it("can grow, and shrink as far as its unfinished plantings allow", async () => {
    const { ownerId, bed } = await setup();
    await plant(ownerId, bed.id, 2, 2);

    const grown = await updateGardenBed(ownerId, bed.id, { gridRows: 13, gridColumns: 13 });
    const shrunk = await updateGardenBed(ownerId, bed.id, { gridRows: 2, gridColumns: 2 });

    expect([grown.gridRows, grown.gridColumns]).toEqual([13, 13]);
    expect([shrunk.gridRows, shrunk.gridColumns]).toEqual([2, 2]);
  });

  it("won't shrink past an unfinished planting, and names it", async () => {
    const { ownerId, bed } = await setup();
    await plant(ownerId, bed.id, 3, 4, "Carrots");

    const message = await errorMessage(updateGardenBed(ownerId, bed.id, { gridRows: 2 }));

    expect(message).toBe("Move or delete Carrots first.");
    expect((await getGardenBed(ownerId, bed.id)).gridRows).toBe(3);
  });

  it("can shrink past a finished planting, which keeps its cell as history", async () => {
    const { ownerId, bed } = await setup();
    const done = await plant(ownerId, bed.id, 3, 4);
    await updatePlanting(ownerId, done.id, { status: "completed" });

    const shrunk = await updateGardenBed(ownerId, bed.id, { gridRows: 1, gridColumns: 1 });

    expect(shrunk.gridRows).toBe(1);
    expect((await getPlanting(ownerId, done.id)).gridRow).toBe(3);
  });

  it("never leaves a planting outside when a resize and a new planting happen at once", async () => {
    let outside = 0;
    for (let round = 0; round < 10; round++) {
      const { ownerId, bed } = await setup();
      await Promise.allSettled([
        updateGardenBed(ownerId, bed.id, { gridRows: 1 }),
        plant(ownerId, bed.id, 3, 1),
      ]);
      const [after] = await db.select().from(gardenBed).where(eq(gardenBed.id, bed.id));
      const plantings = await db.select().from(planting).where(eq(planting.gardenBedId, bed.id));
      outside += plantings.filter((p) => p.gridRow > (after?.gridRows ?? 0)).length;
    }

    expect(outside).toBe(0);
  });
});

describe("a planting's cell", () => {
  it("accepts a repeated status without changing its timestamps", async () => {
    const { ownerId, bed } = await setup();
    const created = await plant(ownerId, bed.id, 1, 1);
    const active = await updatePlanting(ownerId, created.id, { status: "active" });
    expect(active.updatedAt).toEqual(created.updatedAt);
    const finished = await updatePlanting(ownerId, created.id, { status: "completed" });
    const repeated = await updatePlanting(ownerId, created.id, { status: "completed" });
    expect(repeated.endedAt).toEqual(finished.endedAt);
    expect(repeated.updatedAt).toEqual(finished.updatedAt);
  });

  it("is where it was planted", async () => {
    const { ownerId, bed } = await setup();

    const created = await plant(ownerId, bed.id, 3, 4);

    expect([created.gridRow, created.gridColumn]).toEqual([3, 4]);
  });

  it("must be inside the bed's grid", async () => {
    const { ownerId, bed } = await setup();

    expect(await errorMessage(plant(ownerId, bed.id, 4, 1))).toBe(
      "That spot is outside the bed's 3 by 4 grid.",
    );
    expect(await errorStatus(plant(ownerId, bed.id, 1, 5))).toBe(400);
  });

  it("can't hold two unfinished plantings", async () => {
    const { ownerId, bed } = await setup();
    await plant(ownerId, bed.id, 1, 1);

    expect(await errorMessage(plant(ownerId, bed.id, 1, 1))).toBe(
      "That spot already has a planting.",
    );
  });

  it("goes to one of two people who ask for it at once", async () => {
    const { ownerId, bed } = await setup();

    const results = await Promise.allSettled(
      Array.from({ length: 8 }, () => plant(ownerId, bed.id, 2, 2)),
    );

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await cellsInBed(bed.id)).size).toBe(1);
  });

  it("is freed when the planting is finished, for the next crop", async () => {
    const { ownerId, bed } = await setup();
    const first = await plant(ownerId, bed.id, 1, 1);

    const finished = await updatePlanting(ownerId, first.id, { status: "completed" });
    const next = await plant(ownerId, bed.id, 1, 1, "Beans");

    expect(finished).toMatchObject({ status: "completed" });
    expect(finished.endedAt).not.toBeNull();
    expect(next.cropName).toBe("Beans");
  });

  it("must be free again to reopen a finished planting", async () => {
    const { ownerId, bed } = await setup();
    const first = await plant(ownerId, bed.id, 1, 1);
    await updatePlanting(ownerId, first.id, { status: "completed" });
    await plant(ownerId, bed.id, 1, 1, "Beans");

    const blocked = await errorStatus(updatePlanting(ownerId, first.id, { status: "active" }));
    const moved = await updatePlanting(ownerId, first.id, {
      status: "active",
      gridRow: 2,
      gridColumn: 2,
    });

    expect(blocked).toBe(409);
    expect(moved).toMatchObject({ status: "active", endedAt: null, gridRow: 2, gridColumn: 2 });
  });

  it("can be changed to a free cell, or kept, but not taken from another planting", async () => {
    const { ownerId, bed } = await setup();
    const first = await plant(ownerId, bed.id, 1, 1);
    await plant(ownerId, bed.id, 1, 2);

    const moved = await updatePlanting(ownerId, first.id, { gridRow: 3, gridColumn: 4 });
    const kept = await updatePlanting(ownerId, first.id, { gridRow: 3, gridColumn: 4 });
    const taken = await errorStatus(
      updatePlanting(ownerId, first.id, { gridRow: 1, gridColumn: 2 }),
    );

    expect([moved.gridRow, kept.gridColumn, taken]).toEqual([3, 4, 409]);
  });

  it("can't be changed while the planting is finished", async () => {
    const { ownerId, bed } = await setup();
    const first = await plant(ownerId, bed.id, 1, 1);
    await updatePlanting(ownerId, first.id, { status: "completed" });

    const message = await errorMessage(
      updatePlanting(ownerId, first.id, { gridRow: 2, gridColumn: 2 }),
    );

    expect(message).toBe("Reopen the planting before moving it.");
  });
});

describe("moving several plantings at once", () => {
  it("rejects an old arrangement even when the requested destination is free", async () => {
    const { ownerId, bed } = await setup();
    const a = await plant(ownerId, bed.id, 1, 1);
    const snapshot = [{ plantingId: a.id, gridRow: 1, gridColumn: 1 }];
    await movePlantings(
      ownerId,
      bed.id,
      [{ plantingId: a.id, gridRow: 1, gridColumn: 2 }],
      snapshot,
    );

    const status = await errorStatus(
      movePlantings(ownerId, bed.id, [{ plantingId: a.id, gridRow: 2, gridColumn: 2 }], snapshot),
    );

    expect(status).toBe(409);
    expect((await cellsInBed(bed.id)).get(a.id)).toBe("1-2");
  });

  it("rejects a snapshot missing a newly added planting", async () => {
    const { ownerId, bed } = await setup();
    const a = await plant(ownerId, bed.id, 1, 1);
    await plant(ownerId, bed.id, 1, 2);
    expect(
      await errorStatus(
        movePlantings(
          ownerId,
          bed.id,
          [{ plantingId: a.id, gridRow: 2, gridColumn: 2 }],
          [{ plantingId: a.id, gridRow: 1, gridColumn: 1 }],
        ),
      ),
    ).toBe(409);
  });

  it("swaps two plantings", async () => {
    const { ownerId, bed } = await setup();
    const a = await plant(ownerId, bed.id, 1, 1);
    const b = await plant(ownerId, bed.id, 1, 2);

    await movePlantings(ownerId, bed.id, [
      { plantingId: a.id, gridRow: 1, gridColumn: 2 },
      { plantingId: b.id, gridRow: 1, gridColumn: 1 },
    ]);

    const cells = await cellsInBed(bed.id);
    expect([cells.get(a.id), cells.get(b.id)]).toEqual(["1-2", "1-1"]);
  });

  it("moves three plantings round in a circle", async () => {
    const { ownerId, bed } = await setup();
    const a = await plant(ownerId, bed.id, 1, 1);
    const b = await plant(ownerId, bed.id, 1, 2);
    const c = await plant(ownerId, bed.id, 1, 3);

    const result = await movePlantings(ownerId, bed.id, [
      { plantingId: a.id, gridRow: 1, gridColumn: 2 },
      { plantingId: b.id, gridRow: 1, gridColumn: 3 },
      { plantingId: c.id, gridRow: 1, gridColumn: 1 },
    ]);

    const cells = await cellsInBed(bed.id);
    expect([cells.get(a.id), cells.get(b.id), cells.get(c.id)]).toEqual(["1-2", "1-3", "1-1"]);
    expect(result).toHaveLength(3);
  });

  it("changes nothing if the result would put two plantings in one cell", async () => {
    const { ownerId, bed } = await setup();
    const a = await plant(ownerId, bed.id, 1, 1);
    await plant(ownerId, bed.id, 1, 2);
    const before = await cellsInBed(bed.id);

    const status = await errorStatus(
      movePlantings(ownerId, bed.id, [{ plantingId: a.id, gridRow: 1, gridColumn: 2 }]),
    );

    expect(status).toBe(409);
    expect(await cellsInBed(bed.id)).toEqual(before);
  });

  it("changes nothing if any move is outside the grid", async () => {
    const { ownerId, bed } = await setup();
    const a = await plant(ownerId, bed.id, 1, 1);
    const b = await plant(ownerId, bed.id, 1, 2);
    const before = await cellsInBed(bed.id);

    const status = await errorStatus(
      movePlantings(ownerId, bed.id, [
        { plantingId: a.id, gridRow: 2, gridColumn: 2 },
        { plantingId: b.id, gridRow: 9, gridColumn: 1 },
      ]),
    );

    expect(status).toBe(400);
    expect(await cellsInBed(bed.id)).toEqual(before);
  });

  it("refuses a finished planting, or one from another bed, as out of date", async () => {
    const { ownerId, garden, bed } = await setup();
    const done = await plant(ownerId, bed.id, 1, 1);
    await updatePlanting(ownerId, done.id, { status: "completed" });
    const otherBed = await addBed(ownerId, garden.id, { name: "Bed B" });
    const elsewhere = await plant(ownerId, otherBed.id, 1, 1);

    const finished = await errorStatus(
      movePlantings(ownerId, bed.id, [{ plantingId: done.id, gridRow: 2, gridColumn: 2 }]),
    );
    const otherBedsPlanting = await errorStatus(
      movePlantings(ownerId, bed.id, [{ plantingId: elsewhere.id, gridRow: 2, gridColumn: 2 }]),
    );

    expect([finished, otherBedsPlanting]).toEqual([409, 409]);
  });

  it("is refused to people who can't edit plantings, and hidden from people who can't see the bed", async () => {
    const { ownerId, bed } = await setup();
    const a = await plant(ownerId, bed.id, 1, 1);
    const strangerId = await fixtures.user("Sue", "Stranger");

    const status = await errorStatus(
      movePlantings(strangerId, bed.id, [{ plantingId: a.id, gridRow: 2, gridColumn: 2 }]),
    );

    expect(status).toBe(404);
  });

  it("never leaves two plantings in one cell when people rearrange at the same time", async () => {
    const { ownerId, bed } = await setup();
    const a = await plant(ownerId, bed.id, 1, 1);
    const b = await plant(ownerId, bed.id, 1, 2);

    await Promise.allSettled([
      movePlantings(ownerId, bed.id, [
        { plantingId: a.id, gridRow: 1, gridColumn: 2 },
        { plantingId: b.id, gridRow: 1, gridColumn: 1 },
      ]),
      movePlantings(ownerId, bed.id, [{ plantingId: a.id, gridRow: 3, gridColumn: 3 }]),
      plant(ownerId, bed.id, 3, 3),
      updatePlanting(ownerId, b.id, { gridRow: 2, gridColumn: 2 }),
    ]);

    const cells = [...(await cellsInBed(bed.id)).values()];
    expect(new Set(cells).size).toBe(cells.length);
  });
});

// Migration 0020 gave a cell to the plantings made before every planting had one. The test loosens
// the table inside a transaction, adds plantings without one, runs the migration's SQL, and rolls
// everything back.
describe("the migration that placed existing plantings", () => {
  const backfill = readFileSync(
    new URL("../../drizzle/0020_backfill-planting-cells.sql", import.meta.url),
    "utf8",
  )
    .split("--> statement-breakpoint")
    .map((statement) => statement.trim())
    .filter((statement) => statement !== "");
  const ROLL_BACK = new Error("roll back the scratch transaction");

  it("fills each bed in the order its plantings were made, growing the bed when it has to", async () => {
    const { ownerId, bed } = await setup({ gridRows: 1, gridColumns: 2 });
    let placed: { cropName: string; status: string; gridRow: number; gridColumn: number }[] = [];
    let rows = 0;

    try {
      await db.transaction(async (tx) => {
        await tx.execute(sql`alter table planting alter column grid_row drop not null`);
        await tx.execute(sql`alter table planting alter column grid_column drop not null`);
        const crops = ["First", "Second", "Third", "Done"];
        for (const [index, cropName] of crops.entries()) {
          const done = cropName === "Done";
          await tx.execute(sql`insert into planting
            (garden_bed_id, crop_name, planted_at, initial_quantity, initial_quantity_unit,
             status, ended_at, created_by_user_id, created_at)
            values (${bed.id}, ${cropName}, now(), 1, 'plants',
             ${done ? "completed" : "active"}, ${done ? sql`now()` : null}, ${ownerId},
             ${new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString()})`);
        }
        for (const statement of backfill) await tx.execute(sql.raw(statement));
        placed = await tx
          .select({
            cropName: planting.cropName,
            status: planting.status,
            gridRow: planting.gridRow,
            gridColumn: planting.gridColumn,
          })
          .from(planting)
          .where(eq(planting.gardenBedId, bed.id))
          .orderBy(asc(planting.createdAt));
        const [after] = await tx.select().from(gardenBed).where(eq(gardenBed.id, bed.id));
        rows = after?.gridRows ?? 0;
        throw ROLL_BACK;
      });
    } catch (error) {
      if (error !== ROLL_BACK) throw error;
    }

    expect(placed).toEqual([
      { cropName: "First", status: "active", gridRow: 1, gridColumn: 1 },
      { cropName: "Second", status: "active", gridRow: 1, gridColumn: 2 },
      { cropName: "Third", status: "active", gridRow: 2, gridColumn: 1 },
      { cropName: "Done", status: "completed", gridRow: 1, gridColumn: 1 },
    ]);
    expect(rows).toBe(2);
  });
});
