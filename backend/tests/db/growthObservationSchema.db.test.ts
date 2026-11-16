import { randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import type { PgInsertValue } from "drizzle-orm/pg-core";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import {
  garden,
  gardenBed,
  growthObservation,
  observationMeasurement,
  photo,
  planting,
  storedFile,
} from "../../src/db/schema/index.js";
import { nextCell } from "./support/beds.js";
import { createFixtures } from "./support/fixtures.js";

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
    .values({
      gardenId: personalGarden.id,
      name: "Bed A",
      createdByUserId: userId,
    })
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

function insertObservation(
  { userId, plantingId }: { userId: string; plantingId: string },
  overrides: Partial<PgInsertValue<typeof growthObservation>> = {},
) {
  return db
    .insert(growthObservation)
    .values({
      plantingId,
      observedAt: new Date("2026-04-14T09:30:00Z"),
      recordedByUserId: userId,
      ...overrides,
    })
    .returning();
}

async function observationSetup() {
  const setup = await plantingSetup();
  const [observation] = await insertObservation({
    userId: setup.userId,
    plantingId: setup.planting.id,
  });
  if (!observation) throw new Error("Failed to create test observation");
  return { ...setup, observation };
}

function insertMeasurement(
  growthObservationId: string,
  overrides: Partial<PgInsertValue<typeof observationMeasurement>> = {},
) {
  return db
    .insert(observationMeasurement)
    .values({ growthObservationId, metricName: "height", value: "18", unit: "cm", ...overrides })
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

describe("growth_observation", () => {
  it("saves an observation with only the required fields", async () => {
    const { userId, planting: saved } = await plantingSetup();
    const observedAt = new Date("2026-04-14T09:30:00Z");

    const [observation] = await insertObservation({ userId, plantingId: saved.id });

    expect(observation).toMatchObject({
      plantingId: saved.id,
      observedAt,
      notes: null,
      recordedByUserId: userId,
    });
  });

  it("saves notes", async () => {
    const { userId, planting: saved } = await plantingSetup();

    const [observation] = await insertObservation(
      { userId, plantingId: saved.id },
      { notes: "Healthy growth" },
    );

    expect(observation?.notes).toBe("Healthy growth");
  });

  it.each([
    ["planting_id", { plantingId: sql`null` }],
    ["observed_at", { observedAt: sql`null` }],
    ["recorded_by_user_id", { recordedByUserId: sql`null` }],
  ])("requires %s", async (_column, overrides) => {
    const { userId, planting: saved } = await plantingSetup();

    const code = await pgErrorCode(insertObservation({ userId, plantingId: saved.id }, overrides));

    expect(code).toBe(notNullViolation);
  });

  it("can't belong to a planting that doesn't exist", async () => {
    const { userId } = await plantingSetup();

    const code = await pgErrorCode(insertObservation({ userId, plantingId: randomUUID() }));

    expect(code).toBe(foreignKeyViolation);
  });

  it("can't be recorded by someone without a profile", async () => {
    const { planting: saved } = await plantingSetup();

    const code = await pgErrorCode(
      insertObservation({ userId: randomUUID(), plantingId: saved.id }),
    );

    expect(code).toBe(foreignKeyViolation);
  });

  it("is deleted along with its planting", async () => {
    const { planting: saved, observation } = await observationSetup();

    await db.delete(planting).where(eq(planting.id, saved.id));

    expect(
      await db.select().from(growthObservation).where(eq(growthObservation.id, observation.id)),
    ).toEqual([]);
  });

  it("is deleted along with its bed", async () => {
    const { bed, observation } = await observationSetup();

    await db.delete(gardenBed).where(eq(gardenBed.id, bed.id));

    expect(
      await db.select().from(growthObservation).where(eq(growthObservation.id, observation.id)),
    ).toEqual([]);
  });
});

describe("observation_measurement", () => {
  it("saves a measurement and keeps decimal values exact", async () => {
    const { observation } = await observationSetup();

    const [measurement] = await insertMeasurement(observation.id, {
      metricName: "stem_width",
      value: "4.25",
      unit: "mm",
    });

    expect(measurement).toMatchObject({
      growthObservationId: observation.id,
      metricName: "stem_width",
      value: "4.25",
      unit: "mm",
    });
  });

  it("saves a value of 0 and a custom unit", async () => {
    const { observation } = await observationSetup();

    const [measurement] = await insertMeasurement(observation.id, {
      metricName: "flowers",
      value: "0",
      unit: "blossoms",
    });

    expect(measurement).toMatchObject({ value: "0", unit: "blossoms" });
  });

  it("saves several measurements on one observation", async () => {
    const { observation } = await observationSetup();

    await insertMeasurement(observation.id);
    await insertMeasurement(observation.id, {
      metricName: "leaf_count",
      value: "11",
      unit: "count",
    });

    const saved = await db
      .select()
      .from(observationMeasurement)
      .where(eq(observationMeasurement.growthObservationId, observation.id));
    expect(saved).toHaveLength(2);
  });

  it.each([
    ["growth_observation_id", { growthObservationId: sql`null` }],
    ["metric_name", { metricName: sql`null` }],
    ["value", { value: sql`null` }],
    ["unit", { unit: sql`null` }],
  ])("requires %s", async (_column, overrides) => {
    const { observation } = await observationSetup();

    const code = await pgErrorCode(insertMeasurement(observation.id, overrides));

    expect(code).toBe(notNullViolation);
  });

  it.each([
    ["a negative value", { value: "-1" }],
    ["an empty metric name", { metricName: "" }],
    ["a blank metric name", { metricName: "   " }],
    ["an empty unit", { unit: "" }],
    ["a blank unit", { unit: "   " }],
  ])("refuses %s", async (_name, overrides) => {
    const { observation } = await observationSetup();

    const code = await pgErrorCode(insertMeasurement(observation.id, overrides));

    expect(code).toBe(checkViolation);
  });

  it("can't belong to an observation that doesn't exist", async () => {
    await plantingSetup();

    const code = await pgErrorCode(insertMeasurement(randomUUID()));

    expect(code).toBe(foreignKeyViolation);
  });

  it("is deleted along with its observation", async () => {
    const { observation } = await observationSetup();
    const [measurement] = await insertMeasurement(observation.id);
    if (!measurement) throw new Error("Failed to create test measurement");

    await db.delete(growthObservation).where(eq(growthObservation.id, observation.id));

    expect(
      await db
        .select()
        .from(observationMeasurement)
        .where(eq(observationMeasurement.id, measurement.id)),
    ).toEqual([]);
  });

  it("is deleted along with its planting", async () => {
    const { planting: saved, observation } = await observationSetup();
    const [measurement] = await insertMeasurement(observation.id);
    if (!measurement) throw new Error("Failed to create test measurement");

    await db.delete(planting).where(eq(planting.id, saved.id));

    expect(
      await db
        .select()
        .from(observationMeasurement)
        .where(eq(observationMeasurement.id, measurement.id)),
    ).toEqual([]);
  });
});

// Only the row; nothing is sent to Storage, since these tests are about the table.
async function addStoredFile(userId: string, plantingId: string) {
  const [file] = await db
    .insert(storedFile)
    .values({
      storageBucket: "photos",
      storageObjectKey: `plantings/${plantingId}/${randomUUID()}.png`,
      originalFilename: "leaf.png",
      mediaType: "image/png",
      byteSize: 10,
      uploadedByUserId: userId,
    })
    .returning();
  if (!file) throw new Error("Failed to create test stored file");
  storedFileIds.push(file.id);
  return file;
}

describe("photo of an observation", () => {
  it("saves a photo that belongs only to an observation", async () => {
    const { userId, planting: saved, observation } = await observationSetup();
    const file = await addStoredFile(userId, saved.id);

    const [row] = await db
      .insert(photo)
      .values({ storedFileId: file.id, growthObservationId: observation.id })
      .returning();

    expect(row).toMatchObject({ growthObservationId: observation.id, plantingId: null });
  });

  it("still saves a photo that belongs only to a planting", async () => {
    const { userId, planting: saved } = await plantingSetup();
    const file = await addStoredFile(userId, saved.id);

    const [row] = await db
      .insert(photo)
      .values({ storedFileId: file.id, plantingId: saved.id })
      .returning();

    expect(row).toMatchObject({ plantingId: saved.id, growthObservationId: null });
  });

  it("refuses a photo that belongs to both a planting and an observation", async () => {
    const { userId, planting: saved, observation } = await observationSetup();
    const file = await addStoredFile(userId, saved.id);

    const code = await pgErrorCode(
      db.insert(photo).values({
        storedFileId: file.id,
        plantingId: saved.id,
        growthObservationId: observation.id,
      }),
    );

    expect(code).toBe(checkViolation);
  });

  it("refuses a photo that belongs to neither", async () => {
    const { userId, planting: saved } = await plantingSetup();
    const file = await addStoredFile(userId, saved.id);

    const code = await pgErrorCode(db.insert(photo).values({ storedFileId: file.id }));

    expect(code).toBe(checkViolation);
  });

  it("can't belong to an observation that doesn't exist", async () => {
    const { userId, planting: saved } = await plantingSetup();
    const file = await addStoredFile(userId, saved.id);

    const code = await pgErrorCode(
      db.insert(photo).values({ storedFileId: file.id, growthObservationId: randomUUID() }),
    );

    expect(code).toBe(foreignKeyViolation);
  });

  it("is deleted along with its observation", async () => {
    const { userId, planting: saved, observation } = await observationSetup();
    const file = await addStoredFile(userId, saved.id);
    const [row] = await db
      .insert(photo)
      .values({ storedFileId: file.id, growthObservationId: observation.id })
      .returning();
    if (!row) throw new Error("Failed to create test photo");

    await db.delete(growthObservation).where(eq(growthObservation.id, observation.id));

    expect(await db.select().from(photo).where(eq(photo.id, row.id))).toEqual([]);
  });
});
