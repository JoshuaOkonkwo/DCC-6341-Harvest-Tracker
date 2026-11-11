import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { PgInsertValue } from "drizzle-orm/pg-core";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { garden, gardenBed, planting } from "../../src/db/schema/index.js";
import { nextCell } from "./support/beds.js";
import { createFixtures } from "./support/fixtures.js";

const fixtures = createFixtures();
afterEach(() => fixtures.cleanup());

const notNullViolation = "23502";
const foreignKeyViolation = "23503";
const checkViolation = "23514";

async function bedSetup() {
  const userId = await fixtures.user();
  const [personalGarden] = await db
    .insert(garden)
    .values({ ownerUserId: userId, name: "Back yard", createdByUserId: userId })
    .returning();
  if (!personalGarden) throw new Error("Failed to create test garden");
  fixtures.trackGarden(personalGarden.id);
  const [bed] = await db
    .insert(gardenBed)
    .values({
      gardenId: personalGarden.id,
      name: "Bed A",
      createdByUserId: userId,
    })
    .returning();
  if (!bed) throw new Error("Failed to create test bed");
  return { userId, personalGarden, bed };
}

function insertPlanting(
  { userId, bedId }: { userId: string; bedId: string },
  overrides: Partial<PgInsertValue<typeof planting>> = {},
) {
  return db
    .insert(planting)
    .values({
      gardenBedId: bedId,
      ...nextCell(bedId),
      cropName: "Tomato",
      plantedAt: new Date("2026-03-15T12:00:00Z"),
      initialQuantity: "6",
      initialQuantityUnit: "plants",
      createdByUserId: userId,
      ...overrides,
    })
    .returning();
}

async function pgErrorCode(promise: PromiseLike<unknown>) {
  try {
    await promise;
  } catch (error) {
    return (error as { cause?: { code?: string } }).cause?.code;
  }
  return undefined;
}

describe("planting", () => {
  it("saves a planting with only the required fields, as active", async () => {
    const { userId, bed } = await bedSetup();

    const [saved] = await insertPlanting({ userId, bedId: bed.id });

    expect(saved).toMatchObject({
      gardenBedId: bed.id,
      cropName: "Tomato",
      variety: null,
      initialQuantity: "6",
      initialQuantityUnit: "plants",
      expectedYieldQuantity: null,
      expectedYieldUnit: null,
      status: "active",
      endedAt: null,
      notes: null,
      createdByUserId: userId,
    });
  });

  it("saves the optional fields and keeps decimal quantities exact", async () => {
    const { userId, bed } = await bedSetup();

    const [saved] = await insertPlanting(
      { userId, bedId: bed.id },
      {
        variety: "Roma",
        initialQuantity: "2.5",
        initialQuantityUnit: "kg",
        expectedHarvestAt: new Date("2026-07-01T12:00:00Z"),
        expectedYieldQuantity: "10.25",
        expectedYieldUnit: "kg",
        status: "planned",
        notes: "South end",
      },
    );

    expect(saved).toMatchObject({
      variety: "Roma",
      initialQuantity: "2.5",
      expectedYieldQuantity: "10.25",
      expectedYieldUnit: "kg",
      status: "planned",
      notes: "South end",
    });
  });

  it.each([
    ["crop_name", { cropName: sql`null` }],
    ["planted_at", { plantedAt: sql`null` }],
    ["initial_quantity", { initialQuantity: sql`null` }],
    ["initial_quantity_unit", { initialQuantityUnit: sql`null` }],
    ["status", { status: sql`null` }],
  ])("requires %s", async (_column, overrides) => {
    const { userId, bed } = await bedSetup();

    const code = await pgErrorCode(insertPlanting({ userId, bedId: bed.id }, overrides));

    expect(code).toBe(notNullViolation);
  });

  it.each([
    ["an initial quantity of 0", { initialQuantity: "0" }],
    ["a negative initial quantity", { initialQuantity: "-1" }],
    ["an expected yield with no unit", { expectedYieldQuantity: "5" }],
    ["an expected yield unit with no quantity", { expectedYieldUnit: "kg" }],
    ["an expected yield of 0", { expectedYieldQuantity: "0", expectedYieldUnit: "kg" }],
    ["a negative expected yield", { expectedYieldQuantity: "-1", expectedYieldUnit: "kg" }],
    ["a completed planting with no end date", { status: "completed" as const }],
    ["an end date on an active planting", { endedAt: new Date("2026-08-01T12:00:00Z") }],
    [
      "an end date on a planned planting",
      { status: "planned" as const, endedAt: new Date("2026-08-01T12:00:00Z") },
    ],
  ])("refuses %s", async (_name, overrides) => {
    const { userId, bed } = await bedSetup();

    const code = await pgErrorCode(insertPlanting({ userId, bedId: bed.id }, overrides));

    expect(code).toBe(checkViolation);
  });

  it("saves a completed planting with an end date", async () => {
    const { userId, bed } = await bedSetup();
    const endedAt = new Date("2026-08-01T12:00:00Z");

    const [saved] = await insertPlanting(
      { userId, bedId: bed.id },
      { status: "completed", endedAt },
    );

    expect(saved?.status).toBe("completed");
    expect(saved?.endedAt).toEqual(endedAt);
  });

  it("can't belong to a bed that doesn't exist", async () => {
    const { userId } = await bedSetup();

    const code = await pgErrorCode(insertPlanting({ userId, bedId: randomUUID() }));

    expect(code).toBe(foreignKeyViolation);
  });

  it("is deleted along with its bed", async () => {
    const { userId, bed } = await bedSetup();
    const [saved] = await insertPlanting({ userId, bedId: bed.id });
    if (!saved) throw new Error("Failed to create test planting");

    await db.delete(gardenBed).where(eq(gardenBed.id, bed.id));

    expect(await db.select().from(planting).where(eq(planting.id, saved.id))).toEqual([]);
  });

  it("is deleted along with its garden", async () => {
    const { userId, personalGarden, bed } = await bedSetup();
    const [saved] = await insertPlanting({ userId, bedId: bed.id });
    if (!saved) throw new Error("Failed to create test planting");

    await db.delete(garden).where(eq(garden.id, personalGarden.id));

    expect(await db.select().from(planting).where(eq(planting.id, saved.id))).toEqual([]);
  });
});
