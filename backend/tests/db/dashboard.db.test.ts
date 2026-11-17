import { afterEach, expect, it, vi } from "vitest";
import { db } from "../../src/db/index.js";
import { eq } from "drizzle-orm";
import { garden, organization, planting, harvest } from "../../src/db/schema/index.js";
import { getDashboardSummary } from "../../src/services/dashboardService.js";
import { createFixtures } from "./support/fixtures.js";
import { addBed, nextCell } from "./support/beds.js";
const fixtures = createFixtures();
afterEach(async () => {
  vi.useRealTimers();
  await fixtures.cleanup();
});
it("gates cards on personal gardens and counts only active community members", async () => {
  const caller = await fixtures.user();
  const { organization } = await fixtures.organizationWithManager(caller);
  await fixtures.member(organization.id, await fixtures.user(), "Viewer", "invited");
  await fixtures.member(organization.id, await fixtures.user(), "Viewer", "removed");
  await fixtures.member(organization.id, await fixtures.user());
  await fixtures.organizationGarden(organization.id, caller);
  expect(await getDashboardSummary(caller, "UTC")).toMatchObject({
    gardenCount: 0,
    community: null,
    gardenSnapshot: null,
  });
  const [personal] = await db
    .insert(garden)
    .values({ ownerUserId: caller, createdByUserId: caller, name: "Personal" })
    .returning();
  fixtures.trackGarden(personal!.id);
  expect(await getDashboardSummary(caller, "UTC")).toMatchObject({
    gardenCount: 1,
    gardenSnapshot: { id: personal!.id, plantCount: 0 },
    community: { id: organization.id, memberCount: 2, gardenCount: 1 },
  });
});

async function personal(
  owner: string,
  name = "Personal",
  createdAt = new Date("2026-01-01T00:00:00Z"),
) {
  const [created] = await db
    .insert(garden)
    .values({ ownerUserId: owner, createdByUserId: owner, name, createdAt })
    .returning();
  fixtures.trackGarden(created!.id);
  return created!;
}
async function plant(
  owner: string,
  gardenId: string,
  statuses: ("active" | "planned" | "completed")[],
) {
  const bed = await addBed(owner, gardenId, { name: "Bed" });
  await db.insert(planting).values(
    statuses.map((status) => ({
      gardenBedId: bed.id,
      ...nextCell(bed.id),
      cropName: "Basil",
      plantedAt: new Date(),
      initialQuantity: "10",
      initialQuantityUnit: "plants",
      createdByUserId: owner,
      status,
      endedAt: status === "completed" ? new Date() : null,
    })),
  );
}
it("isolates personal gardens, profiles and active planting counts across users and beds", async () => {
  const caller = await fixtures.user("Caller", "Grower");
  const other = await fixtures.user("Other", "Grower");
  const older = await personal(caller, "Older");
  const latest = await personal(caller, "Latest", new Date("2026-02-01T00:00:00Z"));
  const foreign = await personal(other, "Private", new Date("2026-03-01T00:00:00Z"));
  const { organization } = await fixtures.organizationWithManager(caller);
  const shared = await fixtures.organizationGarden(organization.id, caller);
  await plant(caller, latest.id, ["active", "planned", "completed"]);
  await plant(caller, latest.id, ["active"]);
  await plant(caller, older.id, ["active"]);
  await plant(other, foreign.id, ["active", "active", "active"]);
  await plant(caller, shared.id, ["active"]);
  const result = await getDashboardSummary(caller, "UTC");
  expect(result).toMatchObject({
    profile: { firstName: "Caller", lastName: "Grower" },
    gardenCount: 2,
    gardenSnapshot: { id: latest.id, name: "Latest", plantCount: 2 },
    todayHarvests: [],
    weeklyYield: [],
  });
  expect((await getDashboardSummary(other, "UTC")).gardenSnapshot).toEqual({
    id: foreign.id,
    name: "Private",
    plantCount: 3,
  });
});
it("breaks newest-garden timestamp ties by ascending id", async () => {
  const caller = await fixtures.user();
  const first = await personal(caller, "One");
  const second = await personal(caller, "Two");
  const expected = [first, second].sort((a, b) => a.id.localeCompare(b.id))[0]!;
  expect((await getDashboardSummary(caller, "UTC")).gardenSnapshot?.id).toBe(expected.id);
});
it("does not expose organizations through invited, removed or absent memberships", async () => {
  const caller = await fixtures.user();
  const owner = await fixtures.user();
  await personal(caller);
  for (const status of ["invited", "removed"] as const) {
    const { organization } = await fixtures.organizationWithManager(owner);
    await fixtures.member(organization.id, caller, "Viewer", status);
  }
  await fixtures.organizationWithManager(owner);
  expect((await getDashboardSummary(caller, "UTC")).community).toBeNull();
});
it("selects only active organizations by name, then id, and scopes their aggregates", async () => {
  const caller = await fixtures.user();
  const owner = await fixtures.user();
  await personal(caller);
  const choices = [];
  for (const name of ["Zulu", "Alpha", "Alpha"]) {
    const { organization: created } = await fixtures.organizationWithManager(owner);
    await db.update(organization).set({ name }).where(eq(organization.id, created.id));
    await fixtures.member(created.id, caller);
    choices.push({ ...created, name });
  }
  const expected = choices
    .filter((item) => item.name === "Alpha")
    .sort((a, b) => a.id.localeCompare(b.id))[0]!;
  await fixtures.organizationGarden(expected.id, owner);
  const otherOrganization = choices.find((item) => item.name === "Zulu")!;
  await fixtures.organizationGarden(otherOrganization.id, owner);
  await fixtures.organizationGarden(otherOrganization.id, owner);
  await fixtures.member(otherOrganization.id, await fixtures.user());
  await fixtures.member(expected.id, await fixtures.user(), "Viewer", "invited");
  await fixtures.member(expected.id, await fixtures.user(), "Viewer", "removed");
  const excluded = await fixtures.organizationWithManager(owner);
  await db
    .update(organization)
    .set({ name: "Aardvark" })
    .where(eq(organization.id, excluded.organization.id));
  await fixtures.member(excluded.organization.id, caller, "Viewer", "removed");
  expect((await getDashboardSummary(caller, "UTC")).community).toEqual({
    id: expected.id,
    name: "Alpha",
    memberCount: 2,
    gardenCount: 1,
  });
});

async function harvestPlanting(
  owner: string,
  gardenId: string,
  cropName = "Basil",
  completed = false,
) {
  const bed = await addBed(owner, gardenId, { name: "Harvest bed" });
  const [created] = await db
    .insert(planting)
    .values({
      gardenBedId: bed.id,
      ...nextCell(bed.id),
      cropName,
      plantedAt: new Date("2025-01-01T12:00:00Z"),
      initialQuantity: "100",
      initialQuantityUnit: "plants",
      createdByUserId: owner,
      status: completed ? "completed" : "active",
      endedAt: completed ? new Date("2026-01-07T12:00:00Z") : null,
      expectedYieldQuantity: "999",
      expectedYieldUnit: "kg",
    })
    .returning();
  return created!.id;
}
async function recordHarvest(
  plantingId: string,
  userId: string,
  day: string,
  quantity: string,
  unit = "kg",
) {
  await db.insert(harvest).values({
    plantingId,
    recordedByUserId: userId,
    harvestedAt: new Date(`${day}T12:00:00Z`),
    yieldQuantity: quantity,
    yieldUnit: unit,
  });
}
it("populates today's crops and Sunday-to-today yields across personal gardens only", async () => {
  const caller = await fixtures.user(),
    other = await fixtures.user();
  const own = await personal(caller),
    secondGarden = await personal(caller, "Second");
  const foreign = await personal(other);
  const { organization: org } = await fixtures.organizationWithManager(caller);
  const shared = await fixtures.organizationGarden(org.id, caller);
  const basil = await harvestPlanting(caller, own.id);
  const sameCrop = await harvestPlanting(caller, secondGarden.id, " BASIL ", true);
  const carrots = await harvestPlanting(caller, own.id, "Carrot");
  const privatePlanting = await harvestPlanting(other, foreign.id);
  const organizationPlanting = await harvestPlanting(caller, shared.id);
  await recordHarvest(basil, caller, "2026-01-07", "0.1");
  await recordHarvest(sameCrop, other, "2026-01-07", "200", " G ");
  await recordHarvest(carrots, caller, "2026-01-07", "2", "bunches");
  await recordHarvest(basil, caller, "2026-01-04", "0.5");
  await recordHarvest(basil, caller, "2026-01-03", "100");
  await recordHarvest(basil, caller, "2026-01-08", "100");
  await recordHarvest(privatePlanting, other, "2026-01-07", "100");
  await recordHarvest(organizationPlanting, caller, "2026-01-07", "100");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-01-07T18:00:00Z"));
  const result = await getDashboardSummary(caller, "UTC");
  expect(result.todayHarvests).toHaveLength(2);
  expect(result.todayHarvests.find((h) => h.unit === "kg")).toMatchObject({ quantity: 0.3 });
  expect(result.todayHarvests.find((h) => h.unit === "kg")!.cropName.toLowerCase()).toBe("basil");
  expect(result.todayHarvests.find((h) => h.unit === "bunches")).toEqual({
    cropName: "Carrot",
    quantity: 2,
    unit: "bunches",
  });
  expect(result.weeklyYield).toEqual([
    { quantity: 2, unit: "bunches" },
    { quantity: 0.8, unit: "kg" },
  ]);
});
it("changes today and the Sunday boundary by viewer zone without shifting harvest calendar dates", async () => {
  const caller = await fixtures.user(),
    own = await personal(caller);
  const p = await harvestPlanting(caller, own.id);
  await recordHarvest(p, caller, "2026-01-03", "1");
  await recordHarvest(p, caller, "2026-01-04", "2");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-01-04T03:00:00Z"));
  const west = await getDashboardSummary(caller, "America/New_York");
  expect(west.todayHarvests).toEqual([{ cropName: "Basil", quantity: 1, unit: "kg" }]);
  expect(west.weeklyYield).toEqual([{ quantity: 1, unit: "kg" }]);
  const east = await getDashboardSummary(caller, "Pacific/Kiritimati");
  expect(east.todayHarvests).toEqual([{ cropName: "Basil", quantity: 2, unit: "kg" }]);
  expect(east.weeklyYield).toEqual([{ quantity: 2, unit: "kg" }]);
});
it("converts weights without combining distinct custom/count units, and returns empty cards outside the week", async () => {
  const caller = await fixtures.user(),
    own = await personal(caller);
  const p = await harvestPlanting(caller, own.id);
  await recordHarvest(p, caller, "2026-01-07", "1", "lb");
  await recordHarvest(p, caller, "2026-01-07", "16", "oz");
  await recordHarvest(p, caller, "2026-01-07", "2", "items");
  await recordHarvest(p, caller, "2026-01-07", "3", "Items");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-01-07T18:00:00Z"));
  const result = await getDashboardSummary(caller, "UTC");
  expect(result.weeklyYield).toHaveLength(3);
  expect(result.weeklyYield).toEqual(
    expect.arrayContaining([
      { quantity: 3, unit: "Items" },
      { quantity: 2, unit: "items" },
      { quantity: 0.90718474, unit: "kg" },
    ]),
  );
  vi.setSystemTime(new Date("2026-01-11T18:00:00Z"));
  expect(await getDashboardSummary(caller, "UTC")).toMatchObject({
    todayHarvests: [],
    weeklyYield: [],
  });
});
