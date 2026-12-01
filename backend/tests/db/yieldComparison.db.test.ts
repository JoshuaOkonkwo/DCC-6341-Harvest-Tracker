import { afterEach, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { garden, harvest, planting } from "../../src/db/schema/index.js";
import {
  calculateYieldComparison,
  getCurrentYield,
  listPreviousYields,
} from "../../src/services/yieldComparisonService.js";
import { addBed, nextCell } from "./support/beds.js";
import { createFixtures } from "./support/fixtures.js";

const fixtures = createFixtures();
afterEach(() => fixtures.cleanup());

async function makePlanting(
  userId: string,
  year: number,
  options: { cropName?: string; completed?: boolean; isPublic?: boolean; gardenId?: string } = {},
) {
  let gardenId = options.gardenId;
  if (!gardenId) {
    const [created] = await db
      .insert(garden)
      .values({
        name: "Garden",
        ownerUserId: userId,
        createdByUserId: userId,
        isPublic: options.isPublic,
      })
      .returning();
    gardenId = created!.id;
    fixtures.trackGarden(gardenId);
  }
  const bed = await addBed(userId, gardenId, { name: "Bed" });
  const [created] = await db
    .insert(planting)
    .values({
      ...nextCell(bed.id),
      gardenBedId: bed.id,
      createdByUserId: userId,
      cropName: options.cropName ?? "Tomato",
      plantedAt: new Date(Date.UTC(year, 0, 1, 12)),
      initialQuantity: "6",
      initialQuantityUnit: "plants",
      status: options.completed ? "completed" : "active",
      endedAt: options.completed ? new Date(Date.UTC(year, 8, 1, 12)) : null,
    })
    .returning();
  return created!;
}

async function pick(
  crop: Awaited<ReturnType<typeof makePlanting>>,
  yieldQuantity: string,
  yieldUnit: string,
) {
  await db.insert(harvest).values({
    plantingId: crop.id,
    recordedByUserId: crop.createdByUserId,
    harvestedAt: crop.plantedAt,
    yieldQuantity,
    yieldUnit,
  });
}

it("sums compatible quantities, reports excluded harvests and computes signed decimal differences", async () => {
  const user = await fixtures.user();
  const crop = await makePlanting(user, 2025);
  const prior = await makePlanting(user, 2024, { completed: true });
  expect(await getCurrentYield(user, crop.id)).toEqual({
    unit: null,
    units: [],
    baselineUnits: [],
    current: { quantity: null, excludedCount: 0 },
  });
  await pick(crop, "0.1", "KG");
  await pick(crop, "200", "g");
  await pick(crop, "2", "bunches");
  await pick(prior, "250", "g");
  await pick(prior, "6", "heads");

  expect(await getCurrentYield(user, crop.id, " kg ")).toEqual({
    unit: "kg",
    units: expect.arrayContaining(["kg", "g", "lb", "oz", "bunches"]),
    baselineUnits: ["kg", "g", "lb", "oz"],
    current: { quantity: "0.3", excludedCount: 1 },
  });
  expect(
    await calculateYieldComparison(user, crop.id, {
      unit: "kg",
      baseline: { kind: "historical", plantingId: prior.id },
    }),
  ).toEqual({
    unit: "kg",
    current: { quantity: "0.3", excludedCount: 1 },
    baseline: { quantity: "0.25", excludedCount: 1 },
    difference: "0.05",
  });
  for (const [quantity, difference] of [
    ["300", "0"],
    ["400", "-0.1"],
  ]) {
    await expect(
      calculateYieldComparison(user, crop.id, {
        unit: "kg",
        baseline: { kind: "manual", quantity, unit: "g" },
      }),
    ).resolves.toMatchObject({ difference });
  }
  await expect(
    calculateYieldComparison(user, crop.id, {
      unit: "bunches",
      baseline: { kind: "historical", plantingId: prior.id },
    }),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    calculateYieldComparison(user, crop.id, {
      unit: "bunches",
      baseline: { kind: "manual", quantity: "2", unit: "Bunches" },
    }),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    calculateYieldComparison(user, crop.id, {
      unit: "bunches",
      baseline: { kind: "manual", quantity: "1.25", unit: " bunches " },
    }),
  ).resolves.toMatchObject({ difference: "0.75" });
});

it("pages earlier same-crop plantings with harvests in visible listed gardens only", async () => {
  const user = await fixtures.user();
  const stranger = await fixtures.user();
  const crop = await makePlanting(user, 2025);
  const recent = await makePlanting(user, 2024, { completed: true, cropName: " tomato " });
  const org = await fixtures.organizationWithManager(stranger);
  await fixtures.member(org.organization.id, user, "Viewer");
  const visible = await fixtures.organizationGarden(org.organization.id, stranger);
  const older = await makePlanting(stranger, 2023, { completed: true, gardenId: visible.id });
  const hidden = await fixtures.organizationGarden(org.organization.id, stranger);
  await fixtures.hideGardenFromRole(hidden.id, "Viewer");
  const hiddenCrop = await makePlanting(stranger, 2024, { completed: true, gardenId: hidden.id });
  const publicCrop = await makePlanting(stranger, 2024, { completed: true, isPublic: true });
  const active = await makePlanting(user, 2022);
  const newer = await makePlanting(user, 2026, { completed: true });
  const otherCrop = await makePlanting(user, 2024, { completed: true, cropName: "Basil" });
  await makePlanting(user, 2024, { completed: true });
  for (const saved of [recent, older, hiddenCrop, publicCrop, active, newer, otherCrop]) {
    await pick(saved, "1", "kg");
  }

  const first = await listPreviousYields(user, crop.id, { limit: 1 });
  expect(first.items.map((item) => item.id)).toEqual([recent.id]);
  expect(first.next).not.toBeNull();
  const second = await listPreviousYields(user, crop.id, { limit: 1, after: first.next! });
  expect(second.items.map((item) => item.id)).toEqual([older.id]);
  expect(second.next).not.toBeNull();
  const third = await listPreviousYields(user, crop.id, { limit: 1, after: second.next! });
  expect(third.items.map((item) => item.id)).toEqual([active.id]);
  expect(third.next).toBeNull();
  await expect(getCurrentYield(stranger, crop.id)).rejects.toMatchObject({ status: 404 });
  await pick(crop, "2.12345", "kg");
  await expect(
    calculateYieldComparison(user, crop.id, {
      unit: "kg",
      baseline: { kind: "historical", plantingId: active.id },
    }),
  ).resolves.toMatchObject({ difference: "1.12345" });
  for (const forbidden of [hiddenCrop, publicCrop, newer, otherCrop, crop]) {
    await expect(
      calculateYieldComparison(user, crop.id, {
        unit: "kg",
        baseline: { kind: "historical", plantingId: forbidden.id },
      }),
    ).rejects.toMatchObject({ status: 404 });
  }
});
