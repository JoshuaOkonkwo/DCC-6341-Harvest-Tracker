import { randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import type { PgInsertValue } from "drizzle-orm/pg-core";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import {
  garden,
  gardenBed,
  growthObservation,
  harvest,
  photo,
  planting,
  storedFile,
} from "../../src/db/schema/index.js";
import { nextCell } from "./support/beds.js";
import { createFixtures } from "./support/fixtures.js";

// D6HT-55: the harvest table and harvest photos, as docs/data-model.md describes them.

const fixtures = createFixtures();
const storedFileIds: string[] = [];

// Stored files outlive the gardens fixtures removes, and would stop their users being deleted.
afterEach(async () => {
  const ids = storedFileIds.splice(0);
  if (ids.length > 0) {
    await db.delete(photo).where(inArray(photo.storedFileId, ids));
    await db.delete(storedFile).where(inArray(storedFile.id, ids));
  }
  await fixtures.cleanup();
});

const notNullViolation = "23502";
const foreignKeyViolation = "23503";
const checkViolation = "23514";

async function plantingSetup() {
  const userId = await fixtures.user();
  const [personalGarden] = await db
    .insert(garden)
    .values({ ownerUserId: userId, name: "Back yard", createdByUserId: userId })
    .returning();
  if (!personalGarden) throw new Error("Failed to create test garden");
  fixtures.trackGarden(personalGarden.id);
  const [bed] = await db
    .insert(gardenBed)
    .values({ gardenId: personalGarden.id, name: "Bed A", createdByUserId: userId })
    .returning();
  if (!bed) throw new Error("Failed to create test bed");
  const [saved] = await db
    .insert(planting)
    .values({
      gardenBedId: bed.id,
      ...nextCell(bed.id),
      cropName: "Tomato",
      plantedAt: new Date("2026-03-15T12:00:00Z"),
      initialQuantity: "6",
      initialQuantityUnit: "plants",
      createdByUserId: userId,
    })
    .returning();
  if (!saved) throw new Error("Failed to create test planting");
  return { userId, personalGarden, bed, planting: saved };
}

function insertHarvest(
  { userId, plantingId }: { userId: string; plantingId: string },
  overrides: Partial<PgInsertValue<typeof harvest>> = {},
) {
  return db
    .insert(harvest)
    .values({
      plantingId,
      harvestedAt: new Date("2026-06-10T12:00:00Z"),
      yieldQuantity: "3",
      yieldUnit: "lb",
      recordedByUserId: userId,
      ...overrides,
    })
    .returning();
}

async function harvestSetup() {
  const setup = await plantingSetup();
  const [saved] = await insertHarvest({ userId: setup.userId, plantingId: setup.planting.id });
  if (!saved) throw new Error("Failed to create test harvest");
  return { ...setup, harvest: saved };
}

async function pgErrorCode(promise: PromiseLike<unknown>) {
  try {
    await promise;
  } catch (error) {
    return (error as { cause?: { code?: string } }).cause?.code;
  }
  return undefined;
}

async function harvestExists(harvestId: string) {
  return (await db.select().from(harvest).where(eq(harvest.id, harvestId))).length > 0;
}

describe("harvest", () => {
  it("saves a harvest with only the required fields", async () => {
    const { userId, planting: saved } = await plantingSetup();

    const [row] = await insertHarvest({ userId, plantingId: saved.id });

    expect(row).toMatchObject({
      plantingId: saved.id,
      harvestedAt: new Date("2026-06-10T12:00:00Z"),
      yieldQuantity: "3",
      yieldUnit: "lb",
      destination: null,
      notes: null,
      recordedByUserId: userId,
    });
  });

  it("saves a destination and notes, and keeps decimal yields exact", async () => {
    const { userId, planting: saved } = await plantingSetup();

    const [row] = await insertHarvest(
      { userId, plantingId: saved.id },
      { yieldQuantity: "2.50", destination: "Cafeteria", notes: "First pick" },
    );

    expect(row).toMatchObject({
      yieldQuantity: "2.50",
      destination: "Cafeteria",
      notes: "First pick",
    });
  });

  it("allows many harvests of one planting", async () => {
    const { userId, planting: saved } = await plantingSetup();

    await insertHarvest({ userId, plantingId: saved.id });
    await insertHarvest({ userId, plantingId: saved.id });
    await insertHarvest({ userId, plantingId: saved.id });

    expect(await db.select().from(harvest).where(eq(harvest.plantingId, saved.id))).toHaveLength(3);
  });

  it.each([
    ["planting_id", { plantingId: sql`null` }],
    ["harvested_at", { harvestedAt: sql`null` }],
    ["yield_quantity", { yieldQuantity: sql`null` }],
    ["yield_unit", { yieldUnit: sql`null` }],
    ["recorded_by_user_id", { recordedByUserId: sql`null` }],
  ])("requires %s", async (_column, overrides) => {
    const { userId, planting: saved } = await plantingSetup();

    const code = await pgErrorCode(insertHarvest({ userId, plantingId: saved.id }, overrides));

    expect(code).toBe(notNullViolation);
  });

  it.each([
    ["a yield of 0", { yieldQuantity: "0" }],
    ["a negative yield", { yieldQuantity: "-1" }],
    ["an empty unit", { yieldUnit: "" }],
    ["a unit of only spaces", { yieldUnit: "   " }],
  ])("refuses %s", async (_label, overrides) => {
    const { userId, planting: saved } = await plantingSetup();

    const code = await pgErrorCode(insertHarvest({ userId, plantingId: saved.id }, overrides));

    expect(code).toBe(checkViolation);
  });

  it("can't belong to a planting that doesn't exist", async () => {
    const { userId } = await plantingSetup();

    const code = await pgErrorCode(insertHarvest({ userId, plantingId: randomUUID() }));

    expect(code).toBe(foreignKeyViolation);
  });

  it("can't be recorded by someone without a profile", async () => {
    const { planting: saved } = await plantingSetup();

    const code = await pgErrorCode(insertHarvest({ userId: randomUUID(), plantingId: saved.id }));

    expect(code).toBe(foreignKeyViolation);
  });

  it("is deleted along with its planting", async () => {
    const { planting: saved, harvest: row } = await harvestSetup();

    await db.delete(planting).where(eq(planting.id, saved.id));

    expect(await harvestExists(row.id)).toBe(false);
  });

  it("is deleted along with its bed", async () => {
    const { bed, harvest: row } = await harvestSetup();

    await db.delete(gardenBed).where(eq(gardenBed.id, bed.id));

    expect(await harvestExists(row.id)).toBe(false);
  });

  it("is deleted along with its garden", async () => {
    const { personalGarden, harvest: row } = await harvestSetup();

    await db.delete(garden).where(eq(garden.id, personalGarden.id));

    expect(await harvestExists(row.id)).toBe(false);
  });

  it("has row level security on, so the publishable key can't reach it", async () => {
    const [table] = await db.execute<{ relrowsecurity: boolean }>(
      sql`select relrowsecurity from pg_class where relname = 'harvest'`,
    );

    expect(table?.relrowsecurity).toBe(true);
  });
});

// Only the row; nothing is sent to Storage, since these tests are about the table.
async function addStoredFile(userId: string, plantingId: string) {
  const [file] = await db
    .insert(storedFile)
    .values({
      storageBucket: "photos",
      storageObjectKey: `plantings/${plantingId}/${randomUUID()}.png`,
      originalFilename: "basket.png",
      mediaType: "image/png",
      byteSize: 10,
      uploadedByUserId: userId,
    })
    .returning();
  if (!file) throw new Error("Failed to create test stored file");
  storedFileIds.push(file.id);
  return file;
}

async function observationOf(userId: string, plantingId: string) {
  const [row] = await db
    .insert(growthObservation)
    .values({ plantingId, observedAt: new Date("2026-04-14T09:30:00Z"), recordedByUserId: userId })
    .returning();
  if (!row) throw new Error("Failed to create test observation");
  return row;
}

describe("photo of a harvest", () => {
  it("saves a photo that belongs only to a harvest", async () => {
    const { userId, planting: saved, harvest: row } = await harvestSetup();
    const file = await addStoredFile(userId, saved.id);

    const [created] = await db
      .insert(photo)
      .values({ storedFileId: file.id, harvestId: row.id })
      .returning();

    expect(created).toMatchObject({
      harvestId: row.id,
      plantingId: null,
      growthObservationId: null,
    });
  });

  it.each([
    ["a planting and a harvest", { planting: true, observation: false }],
    ["an observation and a harvest", { planting: false, observation: true }],
    ["all three", { planting: true, observation: true }],
  ])("refuses a photo that belongs to %s", async (_label, parents) => {
    const { userId, planting: saved, harvest: row } = await harvestSetup();
    const file = await addStoredFile(userId, saved.id);
    const observation = await observationOf(userId, saved.id);

    const code = await pgErrorCode(
      db.insert(photo).values({
        storedFileId: file.id,
        harvestId: row.id,
        plantingId: parents.planting ? saved.id : null,
        growthObservationId: parents.observation ? observation.id : null,
      }),
    );

    expect(code).toBe(checkViolation);
  });

  it("still refuses a photo that belongs to nothing", async () => {
    const { userId, planting: saved } = await plantingSetup();
    const file = await addStoredFile(userId, saved.id);

    const code = await pgErrorCode(db.insert(photo).values({ storedFileId: file.id }));

    expect(code).toBe(checkViolation);
  });

  it("can't belong to a harvest that doesn't exist", async () => {
    const { userId, planting: saved } = await plantingSetup();
    const file = await addStoredFile(userId, saved.id);

    const code = await pgErrorCode(
      db.insert(photo).values({ storedFileId: file.id, harvestId: randomUUID() }),
    );

    expect(code).toBe(foreignKeyViolation);
  });

  it("is deleted along with its harvest", async () => {
    const { userId, planting: saved, harvest: row } = await harvestSetup();
    const file = await addStoredFile(userId, saved.id);
    const [created] = await db
      .insert(photo)
      .values({ storedFileId: file.id, harvestId: row.id })
      .returning();
    if (!created) throw new Error("Failed to create test photo");

    await db.delete(harvest).where(eq(harvest.id, row.id));

    expect(await db.select().from(photo).where(eq(photo.id, created.id))).toEqual([]);
  });
});
