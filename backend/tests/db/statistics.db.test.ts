import { afterEach, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import {
  garden,
  planting,
  growthObservation,
  observationMeasurement,
  harvest,
} from "../../src/db/schema/index.js";
import { getStatistics, listStatisticsChoices } from "../../src/services/statisticsService.js";
import { createFixtures } from "./support/fixtures.js";
import { addBed, nextCell } from "./support/beds.js";
const fixtures = createFixtures();
afterEach(() => fixtures.cleanup());
const range = { from: "2026-01-01", to: "2026-01-31", timeZone: "UTC" };
async function setup(owner?: string, name = "Basil", gardenId?: string) {
  const userId = owner ?? (await fixtures.user());
  if (!gardenId) {
    const [g] = await db
      .insert(garden)
      .values({ ownerUserId: userId, createdByUserId: userId, name: "Personal" })
      .returning();
    gardenId = g!.id;
    fixtures.trackGarden(gardenId);
  }
  const bed = await addBed(userId, gardenId, { name: "Bed" });
  const [p] = await db
    .insert(planting)
    .values({
      gardenBedId: bed.id,
      cropName: name,
      plantedAt: new Date("2025-01-01T12:00:00Z"),
      initialQuantity: "10",
      initialQuantityUnit: "plants",
      ...nextCell(bed.id),
      createdByUserId: userId,
    })
    .returning();
  return { userId, gardenId, plantingId: p!.id };
}
async function observe(
  p: string,
  userId: string,
  observedAt: string,
  value?: string,
  unit = "cm",
  metric = "height",
) {
  const [o] = await db
    .insert(growthObservation)
    .values({
      plantingId: p,
      recordedByUserId: userId,
      observedAt: new Date(observedAt),
      notes: "Test",
    })
    .returning();
  if (value !== undefined)
    await db
      .insert(observationMeasurement)
      .values({ growthObservationId: o!.id, metricName: metric, unit, value });
  return o!;
}
async function pick(p: string, userId: string, date: string, quantity: string, unit = "kg") {
  await db.insert(harvest).values({
    plantingId: p,
    recordedByUserId: userId,
    harvestedAt: new Date(`${date}T12:00:00Z`),
    yieldQuantity: quantity,
    yieldUnit: unit,
  });
}
it("isolates personal data and rejects even public foreign and organization resources", async () => {
  const own = await setup(),
    other = await setup();
  const org = await fixtures.organizationWithManager(own.userId);
  const orgGarden = await fixtures.organizationGarden(org.organization.id, own.userId);
  const orgPlant = await setup(own.userId, "Basil", orgGarden.id);
  await pick(own.plantingId, own.userId, "2026-01-02", "1");
  await pick(other.plantingId, other.userId, "2026-01-02", "100");
  await pick(orgPlant.plantingId, own.userId, "2026-01-02", "200");
  const result = await getStatistics(own.userId, "harvests", range);
  expect(Number(result.total)).toBe(1);
  expect(result.recordCount).toBe(1);
  expect(
    (await listStatisticsChoices(own.userId, "gardens", {}, { limit: 100 })).items.map((g) => g.id),
  ).toEqual([own.gardenId]);
  for (const gardenId of [other.gardenId, orgGarden.id])
    await expect(
      getStatistics(own.userId, "harvests", { ...range, gardenId }),
    ).rejects.toMatchObject({ status: 404 });
  await expect(
    getStatistics(own.userId, "growth", { ...range, plantingIds: [other.plantingId] }),
  ).rejects.toMatchObject({ status: 404 });
});
it("sums decimal quantities exactly, fills days and excludes prior harvests and incompatible units", async () => {
  const own = await setup();
  await pick(own.plantingId, own.userId, "2025-12-31", "100");
  await pick(own.plantingId, own.userId, "2026-01-02", "0.1");
  await pick(own.plantingId, own.userId, "2026-01-02", "200", "g");
  await pick(own.plantingId, own.userId, "2026-01-03", "2", "bunches");
  const result = await getStatistics(own.userId, "harvests", {
    ...range,
    from: "2026-01-01",
    to: "2026-01-04",
    unit: "kg",
    timeZone: "Pacific/Kiritimati",
  });
  expect(result.total).toMatch(/^0\.30*$/);
  expect(result.recordCount).toBe(2);
  expect(result.excludedCount).toBe(1);
  expect(result.series[0]!.points.map((p) => Number(p.cumulative))).toEqual([0, 0.3, 0.3, 0.3]);
  expect(result.series[0]!.points.map((p) => p.count)).toEqual([0, 2, 0, 0]);
});
it("buckets weeks on Sunday and clips partial weeks to the requested range", async () => {
  const own = await setup();
  await pick(own.plantingId, own.userId, "2026-11-07", "2");
  await pick(own.plantingId, own.userId, "2026-11-08", "3");
  const result = await getStatistics(own.userId, "harvests", {
    ...range,
    from: "2026-07-01",
    to: "2026-11-10",
  });
  expect(result.bucket).toBe("week");
  const points = result.series[0]!.points;
  expect(points[0]!.date).toBe("2026-07-01");
  expect(points.find((p) => p.date === "2026-11-01")?.value).toMatch(/^2(\.0+)?$/);
  expect(points.at(-1)).toMatchObject({ date: "2026-11-08", endDate: "2026-11-10" });
  expect(Number(points.at(-1)!.cumulative)).toBe(5);
});
it("chooses the latest compatible observation per planting and day without averaging or zero filling", async () => {
  const own = await setup(),
    second = await setup(own.userId, "Basil", own.gardenId);
  await observe(own.plantingId, own.userId, "2026-01-02T08:00:00Z", "10");
  const latest = await observe(
    own.plantingId,
    own.userId,
    "2026-01-02T09:00:00Z",
    "200",
    "mm",
    " HEIGHT ",
  );
  await observe(own.plantingId, own.userId, "2026-01-02T10:00:00Z", "50", "kg");
  await observe(own.plantingId, own.userId, "2026-01-03T09:00:00Z");
  await observe(own.plantingId, own.userId, "2026-01-04T09:00:00Z", "30");
  await observe(second.plantingId, own.userId, "2026-01-02T09:00:00Z", "40");
  const result = await getStatistics(own.userId, "growth", {
    ...range,
    plantingIds: [own.plantingId, second.plantingId],
    metric: "height",
    unit: "cm",
  });
  const series = result.series.find((s) => s.id === own.plantingId)!;
  expect(series.points.map((p) => Number(p.value))).toEqual([20, 30]);
  expect(series.points[0]!.observationId).toBe(latest.id);
  expect(Number(series.change)).toBe(10);
  expect(result.excludedCount).toBe(1);
  expect(
    result.series.find((s) => s.id === second.plantingId)!.points.map((p) => Number(p.value)),
  ).toEqual([40]);
});
it("resolves equal observation timestamps by id and preserves DST local dates", async () => {
  const own = await setup();
  const first = await observe(own.plantingId, own.userId, "2026-11-01T06:30:00Z", "10");
  const second = await observe(own.plantingId, own.userId, "2026-11-01T06:30:00Z", "20");
  await observe(own.plantingId, own.userId, "2026-11-01T03:30:00Z", "999");
  const result = await getStatistics(own.userId, "growth", {
    ...range,
    from: "2026-11-01",
    to: "2026-11-01",
    timeZone: "America/New_York",
    plantingIds: [own.plantingId],
  });
  const expected = [first, second].sort((a, b) => b.id.localeCompare(a.id))[0]!;
  expect(result.series[0]!.points).toHaveLength(1);
  expect(result.series[0]!.points[0]!.observationId).toBe(expected.id);
  expect(result.series[0]!.points[0]!.date).toBe("2026-11-01");
});
it("aggregates beyond history pagination and handles custom units separately", async () => {
  const own = await setup();
  await db.insert(harvest).values(
    Array.from({ length: 105 }, () => ({
      plantingId: own.plantingId,
      recordedByUserId: own.userId,
      harvestedAt: new Date("2026-01-02T12:00:00Z"),
      yieldQuantity: "1",
      yieldUnit: "bunches",
    })),
  );
  await pick(own.plantingId, own.userId, "2026-01-02", "20", "items");
  const result = await getStatistics(own.userId, "harvests", { ...range, unit: "bunches" });
  expect(Number(result.total)).toBe(105);
  expect(result.recordCount).toBe(105);
  expect(result.excludedCount).toBe(1);
  await expect(
    getStatistics(own.userId, "harvests", { ...range, unit: "cm" }),
  ).rejects.toMatchObject({ status: 400 });
});
it("paginates selectors, distinguishes crop spelling from varieties and rejects crossed filters", async () => {
  const own = await setup(),
    second = await setup(own.userId, " BASIL ", own.gardenId),
    third = await setup(own.userId, "Tomato", own.gardenId);
  const crops = await listStatisticsChoices(own.userId, "crops", {}, { limit: 1 });
  expect(crops.items[0]?.id).toBe("basil");
  expect(crops.nextCursor).toBeTruthy();
  const next = await listStatisticsChoices(
    own.userId,
    "crops",
    {},
    { limit: 1, cursor: crops.nextCursor! },
  );
  expect(next.items[0]?.id).toBe("tomato");
  const matches = await listStatisticsChoices(
    own.userId,
    "plantings",
    { crop: "basil" },
    { limit: 100, q: "Personal" },
  );
  expect(matches.items.map((p) => p.id).sort()).toEqual([own.plantingId, second.plantingId].sort());
  await expect(
    getStatistics(own.userId, "growth", {
      ...range,
      crop: "basil",
      plantingIds: [third.plantingId],
    }),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    getStatistics(own.userId, "growth", {
      ...range,
      plantingIds: [own.plantingId, third.plantingId],
    }),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    listStatisticsChoices(own.userId, "plantings", {}, { limit: 1, cursor: "bad" }),
  ).rejects.toMatchObject({ status: 400 });
});

it("reads more than an observation history page and retains the latest measurement in a Sunday week", async () => {
  const own = await setup();
  const observations = await db
    .insert(growthObservation)
    .values(
      Array.from({ length: 105 }, (_, i) => ({
        plantingId: own.plantingId,
        recordedByUserId: own.userId,
        observedAt: new Date(Date.parse("2026-11-08T08:00:00Z") + i * 60000),
        notes: "Measurement",
      })),
    )
    .returning();
  await db.insert(observationMeasurement).values(
    observations.map((o, i) => ({
      growthObservationId: o.id,
      metricName: "height",
      value: String(i),
      unit: "cm",
    })),
  );
  const result = await getStatistics(own.userId, "growth", {
    ...range,
    from: "2026-07-01",
    to: "2026-11-15",
    plantingIds: [own.plantingId],
  });
  expect(result.bucket).toBe("week");
  expect(result.recordCount).toBe(105);
  expect(result.series[0]!.points).toHaveLength(1);
  expect(Number(result.series[0]!.latest)).toBe(104);
  expect(result.series[0]!.points[0]!.count).toBe(105);
  expect(result.series[0]!.change).toBeNull();
});
it("reports no measurement data without fabricating a zero growth point", async () => {
  const own = await setup();
  const empty = await getStatistics(own.userId, "growth", {
    ...range,
    plantingIds: [own.plantingId],
  });
  expect(empty.unit).toBeNull();
  expect(empty.series).toEqual([]);
  await observe(own.plantingId, own.userId, "2025-12-01T09:00:00Z", "20");
  const outside = await getStatistics(own.userId, "growth", {
    ...range,
    plantingIds: [own.plantingId],
  });
  expect(outside.unit).toBe("cm");
  expect(outside.series[0]!.points).toEqual([]);
  expect(outside.series[0]!.latest).toBeNull();
});
