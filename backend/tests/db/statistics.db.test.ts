import { afterEach, expect, it } from "vitest";
import { eq } from "drizzle-orm";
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
it("covers the caller's gardens and the organization gardens they can view, and nobody else's", async () => {
  const own = await setup(),
    other = await setup();
  await db.update(garden).set({ isPublic: true }).where(eq(garden.id, other.gardenId));
  const owner = await fixtures.user();
  const org = await fixtures.organizationWithManager(owner);
  await fixtures.member(org.organization.id, own.userId, "Viewer");
  const orgGarden = await fixtures.organizationGarden(org.organization.id, owner);
  const orgPlant = await setup(owner, "Basil", orgGarden.id);
  const hidden = await fixtures.organizationGarden(org.organization.id, owner);
  await fixtures.hideGardenFromRole(hidden.id, "Viewer");
  const hiddenPlant = await setup(owner, "Basil", hidden.id);
  const left = await fixtures.organizationWithManager(owner);
  await fixtures.member(left.organization.id, own.userId, "Contributor", "removed");
  const leftGarden = await fixtures.organizationGarden(left.organization.id, owner);
  const leftPlant = await setup(owner, "Basil", leftGarden.id);
  await pick(own.plantingId, own.userId, "2026-01-02", "1");
  await pick(other.plantingId, other.userId, "2026-01-02", "100");
  await pick(orgPlant.plantingId, owner, "2026-01-02", "20");
  await pick(hiddenPlant.plantingId, owner, "2026-01-02", "300");
  await pick(leftPlant.plantingId, owner, "2026-01-02", "4000");

  const result = await getStatistics(own.userId, "harvests", range);
  expect(Number(result.total)).toBe(21);
  expect(result.recordCount).toBe(2);
  const gardens = (await listStatisticsChoices(own.userId, "gardens", {}, { limit: 100 })).items;
  expect(gardens.map((g) => g.id).sort()).toEqual([own.gardenId, orgGarden.id].sort());
  // An organization garden names its organization; a personal one doesn't.
  expect(gardens.find((g) => g.id === orgGarden.id)!.detail).toBe(org.organization.name);
  expect(gardens.find((g) => g.id === own.gardenId)!.detail).toBeNull();
  expect(
    Number(
      (await getStatistics(own.userId, "harvests", { ...range, gardenId: orgGarden.id })).total,
    ),
  ).toBe(20);
  for (const gardenId of [other.gardenId, hidden.id, leftGarden.id])
    await expect(
      getStatistics(own.userId, "harvests", { ...range, gardenId }),
    ).rejects.toMatchObject({ status: 404 });
  for (const plantingId of [other.plantingId, hiddenPlant.plantingId, leftPlant.plantingId])
    await expect(
      getStatistics(own.userId, "growth", { ...range, plantingIds: [plantingId] }),
    ).rejects.toMatchObject({ status: 404 });
});
it("names plantings crop first, then where they grow, with the parts given separately", async () => {
  const own = await setup(undefined, "Basil");
  await db.update(planting).set({ variety: "Genovese" }).where(eq(planting.id, own.plantingId));
  const [choice] = (await listStatisticsChoices(own.userId, "plantings", {}, { limit: 10 })).items;
  expect(choice).toMatchObject({
    id: own.plantingId,
    label: "Basil (Genovese), Bed, Personal",
    cropName: "Basil",
    variety: "Genovese",
    gardenName: "Personal",
    bedName: "Bed",
  });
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
it("aggregates weights beyond history pagination and rejects count units", async () => {
  const own = await setup();
  await db.insert(harvest).values(
    Array.from({ length: 105 }, () => ({
      plantingId: own.plantingId,
      recordedByUserId: own.userId,
      harvestedAt: new Date("2026-01-02T12:00:00Z"),
      yieldQuantity: "1",
      yieldUnit: "oz",
    })),
  );
  await pick(own.plantingId, own.userId, "2026-01-02", "20", "items");
  const result = await getStatistics(own.userId, "harvests", { ...range, unit: "oz" });
  expect(Number(result.total)).toBe(105);
  expect(result.recordCount).toBe(105);
  expect(result.excludedCount).toBe(1);
  await expect(
    getStatistics(own.userId, "harvests", { ...range, unit: "items" }),
  ).rejects.toMatchObject({ status: 400 });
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

it("defaults a gram harvest to grams and still allows explicit conversion", async () => {
  const own = await setup();
  await pick(own.plantingId, own.userId, "2026-01-02", "500", "g");
  const native = await getStatistics(own.userId, "harvests", range);
  expect(native.unit).toBe("g");
  expect(native.units[0]).toBe("g");
  expect(Number(native.total)).toBe(500);
  expect(native.excludedCount).toBe(0);
  const converted = await getStatistics(own.userId, "harvests", { ...range, unit: "kg" });
  expect(converted.unit).toBe("kg");
  expect(Number(converted.total)).toBe(0.5);
});
it("chooses the most common weight unit across all history regardless of period or non-weight frequency", async () => {
  const own = await setup();
  for (let index = 0; index < 3; index++) {
    await pick(own.plantingId, own.userId, "2025-12-01", "1", "kg");
  }
  await pick(own.plantingId, own.userId, "2026-01-02", "2", "bunches");
  await pick(own.plantingId, own.userId, "2026-01-02", "3", "bunches");
  await pick(own.plantingId, own.userId, "2026-01-02", "100", "g");
  const selected = await getStatistics(own.userId, "harvests", range);
  expect(selected.unit).toBe("kg");
  expect(Number(selected.total)).toBe(0.1);
  expect(selected.recordCount).toBe(1);
  expect(selected.excludedCount).toBe(2);
  expect(selected.units).not.toContain("bunches");
  expect(selected.units).toContain("kg");
  const empty = await getStatistics(own.userId, "harvests", {
    ...range,
    from: "2026-02-01",
    to: "2026-02-02",
  });
  expect(empty.unit).toBe("kg");
  expect(Number(empty.total)).toBe(0);
});
it("keeps default unit frequency scoped to the selected crop, planting and personal garden", async () => {
  const own = await setup();
  const other = await setup(own.userId, "Tomato", own.gardenId);
  await pick(own.plantingId, own.userId, "2026-01-02", "2", "lb");
  for (let index = 0; index < 3; index++) {
    await pick(other.plantingId, own.userId, "2026-01-02", "1", "kg");
  }
  const selected = await getStatistics(own.userId, "harvests", {
    ...range,
    crop: "basil",
    gardenId: own.gardenId,
    plantingIds: [own.plantingId],
  });
  expect(selected.unit).toBe("lb");
  const second = await getStatistics(own.userId, "harvests", {
    ...range,
    plantingIds: [other.plantingId],
  });
  expect(second.unit).toBe("kg");
  expect(Number(second.total)).toBe(3);
});
it("paginates planting choices with deterministic dates and ids without leaking other gardens", async () => {
  const own = await setup();
  await setup(own.userId, "Basil", own.gardenId);
  const foreign = await setup();
  const seen: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await listStatisticsChoices(
      own.userId,
      "plantings",
      { gardenId: own.gardenId },
      { limit: 1, cursor },
    );
    seen.push(...page.items.map((item) => item.id));
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  expect(seen).toHaveLength(2);
  expect(new Set(seen).size).toBe(2);
  expect(seen).toContain(own.plantingId);
  expect(seen).not.toContain(foreign.plantingId);
});

it("returns no points or unit options for plantings harvested only in heads or bunches", async () => {
  const own = await setup();
  await pick(own.plantingId, own.userId, "2026-01-02", "3", "heads");
  await pick(own.plantingId, own.userId, "2026-01-02", "2", "bunches");
  const result = await getStatistics(own.userId, "harvests", {
    ...range,
    plantingIds: [own.plantingId],
  });
  expect(result).toMatchObject({
    unit: null,
    units: [],
    series: [],
    recordCount: 0,
    excludedCount: 2,
    total: "0",
  });
});
it("converts g, kg, oz and lb into the planting's most frequent recorded weight unit", async () => {
  const own = await setup();
  await pick(own.plantingId, own.userId, "2025-12-01", "10", " G ");
  await pick(own.plantingId, own.userId, "2026-01-02", "100", "g");
  await pick(own.plantingId, own.userId, "2026-01-02", "1", "kg");
  await pick(own.plantingId, own.userId, "2026-01-02", "1", "oz");
  await pick(own.plantingId, own.userId, "2026-01-02", "1", "lb");
  await pick(own.plantingId, own.userId, "2026-01-02", "5", "heads");
  const result = await getStatistics(own.userId, "harvests", {
    ...range,
    plantingIds: [own.plantingId],
  });
  expect(result.unit).toBe("g");
  expect(Number(result.total)).toBe(1581.941893125);
  expect(result.recordCount).toBe(4);
  expect(result.excludedCount).toBe(1);
  expect([...result.units].sort()).toEqual(["g", "kg", "lb", "oz"]);
});

it("says, for each charted planting, whether the caller may record harvests and observations", async () => {
  const own = await setup();
  const owner = await fixtures.user();
  const org = await fixtures.organizationWithManager(owner);
  const school = await fixtures.organizationGarden(org.organization.id, owner);
  const schoolPlant = await setup(owner, "Basil", school.id);
  const viewer = await fixtures.user();
  await fixtures.member(org.organization.id, viewer, "Viewer");
  const contributor = await fixtures.user();
  await fixtures.member(org.organization.id, contributor, "Contributor");

  const rights = async (userId: string, plantingId: string) =>
    (await getStatistics(userId, "harvests", { ...range, plantingIds: [plantingId] })).plantings;

  expect(await rights(own.userId, own.plantingId)).toEqual([
    { id: own.plantingId, canAddHarvest: true, canAddObservation: true },
  ]);
  expect(await rights(viewer, schoolPlant.plantingId)).toEqual([
    { id: schoolPlant.plantingId, canAddHarvest: false, canAddObservation: false },
  ]);
  expect(await rights(contributor, schoolPlant.plantingId)).toEqual([
    { id: schoolPlant.plantingId, canAddHarvest: true, canAddObservation: true },
  ]);
  // Without plantings asked for by id, there's nothing to say.
  expect((await getStatistics(own.userId, "harvests", range)).plantings).toEqual([]);
});
