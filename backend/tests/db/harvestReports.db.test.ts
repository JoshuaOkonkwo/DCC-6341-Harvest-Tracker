import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import {
  garden,
  gardenBed,
  growthObservation,
  harvest,
  planting,
} from "../../src/db/schema/index.js";
import { readHarvestReport, writeHarvestReport } from "../../src/lib/harvestReportFile.js";
import {
  exportHarvestReport,
  harvestReportAccess,
  importHarvestReport,
} from "../../src/services/harvestReportService.js";
import { createHarvest } from "../../src/services/harvestService.js";
import { addBed, nextCell } from "./support/beds.js";
import { createFixtures } from "./support/fixtures.js";

const fixtures = createFixtures();
afterEach(() => fixtures.cleanup());
const period = { from: "2026-05-01", to: "2026-05-31" };

async function addPlanting(
  userId: string,
  bedId: string,
  cropCategory: "fruiting" | "root" | "leafy_green",
  plantedAt = "2026-05-16",
) {
  const [row] = await db
    .insert(planting)
    .values({
      gardenBedId: bedId,
      ...nextCell(bedId),
      cropName: "Basil",
      variety: "Genovese",
      cropCategory,
      plantedAt: new Date(`${plantedAt}T12:00:00.000Z`),
      initialQuantity: "2",
      initialQuantityUnit: "plants",
      createdByUserId: userId,
    })
    .returning();
  return row;
}

async function setup() {
  const ownerId = await fixtures.user();
  const [g] = await db
    .insert(garden)
    .values({
      ownerUserId: ownerId,
      createdByUserId: ownerId,
      name: "My garden",
      description: "Saved",
      isPublic: true,
    })
    .returning();
  fixtures.trackGarden(g.id);
  const bed = await addBed(ownerId, g.id, { name: "Bed A", gridRows: 3, gridColumns: 5 });
  const plant = await addPlanting(ownerId, bed.id, "fruiting");
  return { ownerId, garden: g, bed, plant };
}

function plantingLine(plantId: string, bedId: string, bedName: string, ...harvestValues: string[]) {
  return [
    plantId,
    "Spring 2026",
    "2026-05-16",
    "Basil",
    "Genovese",
    "Fruiting",
    "Seed",
    "2",
    "plants",
    bedName,
    bedId,
    "A1",
    "Active",
    "",
    ...harvestValues,
  ];
}

function bedLine(id: string, name: string, rows = "3", columns = "5") {
  return [id, name, "", rows, columns];
}

function record(userId: string, plantingId: string, date: string, quantity: string) {
  return createHarvest(userId, plantingId, {
    harvestedAt: `${date}T12:00:00.000Z`,
    yieldQuantity: quantity,
    yieldUnit: "kg",
    photos: [],
  });
}

async function observe(userId: string, plantingId: string) {
  const [row] = await db
    .insert(growthObservation)
    .values({
      plantingId,
      recordedByUserId: userId,
      observedAt: new Date("2026-05-21T12:00:00.000Z"),
      notes: "Leaves",
    })
    .returning();
  return row;
}

describe("garden reports", () => {
  it.each(["csv", "xlsx"] as const)(
    "exports plantings and empty beds and imports a new garden as %s",
    async (format) => {
      const { ownerId, garden: g, bed, plant } = await setup();
      const empty = await addBed(ownerId, g.id, { name: "Empty", gridRows: 2, gridColumns: 4 });
      const root = await addPlanting(ownerId, bed.id, "root", "2026-05-31");
      const blank = await addPlanting(ownerId, bed.id, "leafy_green", "2026-05-01");
      await addPlanting(ownerId, bed.id, "root", "2026-06-01");
      await record(ownerId, plant.id, "2026-06-08", "4");
      await record(ownerId, plant.id, "2026-05-22", "1.2");
      await record(ownerId, root.id, "2026-06-09", "5");
      await record(ownerId, root.id, "2026-06-01", "2");

      const file = await exportHarvestReport(ownerId, { gardenId: g.id, format, ...period });
      const workbook = await readHarvestReport(file, format);
      expect(workbook.errors).toEqual([]);
      expect(workbook.name).toBe("My garden");
      expect(workbook.beds).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ "Bed ID": empty.id, "Bed Rows": 2, "Bed Columns": 4 }),
        ]),
      );
      expect(
        workbook.plantings.map((row) => [row["Planting ID"], row.harvests.map(([q]) => q)]),
      ).toEqual([
        [blank.id, []],
        [plant.id, ["1.2", "4"]],
        [root.id, ["2"]],
      ]);

      const preview = await importHarvestReport(ownerId, { mode: "new", format }, file, false);
      expect(preview).toMatchObject({
        gardenId: null,
        incoming: { beds: 2, plantings: 3, harvests: 3 },
        errors: [],
      });
      const created = await importHarvestReport(ownerId, { mode: "new", format }, file, true);
      expect(created.gardenId).toBeTruthy();
      expect(created.gardenId).not.toBe(g.id);
      fixtures.trackGarden(created.gardenId!);
      const [gardenCopy] = await db.select().from(garden).where(eq(garden.id, created.gardenId!));
      expect(gardenCopy).toMatchObject({
        name: "My garden",
        ownerUserId: ownerId,
        isPublic: false,
      });
      const copyBeds = await db
        .select()
        .from(gardenBed)
        .where(eq(gardenBed.gardenId, created.gardenId!));
      expect(copyBeds.find(({ name }) => name === "Empty")).toMatchObject({
        gridRows: 2,
        gridColumns: 4,
      });
      expect(copyBeds.every(({ id }) => id !== empty.id && id !== bed.id)).toBe(true);
    },
  );

  it("requires a fresh preview and retains matched records while removing omitted records", async () => {
    const { ownerId, garden: g, bed, plant } = await setup();
    const omittedBed = await addBed(ownerId, g.id, { name: "Omitted" });
    const omitted = await addPlanting(ownerId, omittedBed.id, "root");
    const keptObservation = await observe(ownerId, plant.id);
    const removedObservation = await observe(ownerId, omitted.id);
    const keptHarvest = await record(ownerId, plant.id, "2026-05-20", "2.000");
    const removedHarvest = await record(ownerId, plant.id, "2026-05-22", "3");
    const file = await writeHarvestReport(
      "csv",
      "Workbook name",
      period,
      [plantingLine(plant.id, bed.id, "Renamed", "2", "kg", "2026-05-20")],
      [bedLine(bed.id, "Renamed", "4", "5"), bedLine("", "New empty")],
      1,
    );
    const query = { mode: "replace", gardenId: g.id, format: "csv" } as const;

    await expect(importHarvestReport(ownerId, query, file, true)).rejects.toMatchObject({
      status: 409,
    });
    let preview = await importHarvestReport(ownerId, query, file, false);
    expect(preview).toMatchObject({
      gardenName: g.name,
      gardenId: null,
      removed: { beds: 1, plantings: 1, harvests: 1, observations: 1, photos: 0 },
    });
    await db.update(gardenBed).set({ gridRows: 4 }).where(eq(gardenBed.id, omittedBed.id));
    await expect(
      importHarvestReport(ownerId, { ...query, confirmation: preview.confirmation! }, file, true),
    ).rejects.toMatchObject({ status: 409 });
    expect(await db.select().from(planting).where(eq(planting.id, omitted.id))).toHaveLength(1);

    preview = await importHarvestReport(ownerId, query, file, false);
    const result = await importHarvestReport(
      ownerId,
      { ...query, confirmation: preview.confirmation! },
      file,
      true,
    );
    expect(result.gardenId).toBe(g.id);
    const [savedGarden] = await db.select().from(garden).where(eq(garden.id, g.id));
    expect(savedGarden).toMatchObject({
      name: g.name,
      description: "Saved",
      isPublic: true,
      ownerUserId: ownerId,
    });
    const [savedBed] = await db.select().from(gardenBed).where(eq(gardenBed.id, bed.id));
    expect(savedBed).toMatchObject({
      name: "Renamed",
      gridRows: 4,
      qrIdentifier: bed.qrIdentifier,
    });
    expect(await db.select().from(gardenBed).where(eq(gardenBed.id, omittedBed.id))).toEqual([]);
    expect(await db.select().from(harvest).where(eq(harvest.id, removedHarvest.id))).toEqual([]);
    expect(await db.select().from(harvest).where(eq(harvest.id, keptHarvest.id))).toHaveLength(1);
    expect(
      await db.select().from(growthObservation).where(eq(growthObservation.id, keptObservation.id)),
    ).toHaveLength(1);
    expect(
      await db
        .select()
        .from(growthObservation)
        .where(eq(growthObservation.id, removedObservation.id)),
    ).toEqual([]);
  });

  it("validates the whole workbook before writing and denies public link-only replacement", async () => {
    const { ownerId, garden: g, bed, plant } = await setup();
    const file = await writeHarvestReport(
      "csv",
      "Workbook",
      period,
      [plantingLine(plant.id, bed.id, bed.name, "2", "", "2026-05-20")],
      [bedLine(bed.id, bed.name)],
      1,
    );
    const preview = await importHarvestReport(ownerId, { mode: "new", format: "csv" }, file, true);
    expect(preview.gardenId).toBeNull();
    expect(preview.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "Harvest Unit" })]),
    );
    const stranger = await fixtures.user();
    await expect(harvestReportAccess(stranger, g.id)).rejects.toMatchObject({ status: 404 });
    await expect(
      importHarvestReport(
        stranger,
        { mode: "replace", gardenId: g.id, format: "csv" },
        file,
        false,
      ),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("lets organization viewers export and denies replacement without edit_garden", async () => {
    const ownerId = await fixtures.user();
    const { organization } = await fixtures.organizationWithManager(ownerId);
    const orgGarden = await fixtures.organizationGarden(organization.id, ownerId);
    const viewer = await fixtures.user();
    await fixtures.member(organization.id, viewer, "Viewer");
    const query = { gardenId: orgGarden.id, format: "csv" } as const;
    const file = await exportHarvestReport(viewer, { ...query, ...period });
    expect(await harvestReportAccess(viewer, orgGarden.id)).toMatchObject({ canReplace: false });
    await expect(
      importHarvestReport(viewer, { ...query, mode: "replace" }, file, false),
    ).rejects.toMatchObject({ status: 403 });
  });
});
