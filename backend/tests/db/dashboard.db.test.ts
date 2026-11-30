import { afterEach, expect, it, vi } from "vitest";
import { db } from "../../src/db/index.js";
import { eq } from "drizzle-orm";
import {
  garden,
  growthObservation,
  harvest,
  organizationMembership,
  planting,
} from "../../src/db/schema/index.js";
import { setGardenPermission } from "../../src/repositories/gardenPermissionRepository.js";
import { findBuiltInRole } from "../../src/repositories/resourceRoleRepository.js";
import { getDashboardSummary } from "../../src/services/dashboardService.js";
import { createFixtures } from "./support/fixtures.js";
import { addBed, nextCell } from "./support/beds.js";
const fixtures = createFixtures();
afterEach(async () => {
  vi.useRealTimers();
  await fixtures.cleanup();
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
// A planting in a new bed of the garden. The bed is added by `bedBy`, who must be allowed to; the
// planting is credited to `owner`, at `createdAt` when given.
async function harvestPlanting(
  owner: string,
  gardenId: string,
  cropName = "Basil",
  completed = false,
  options: { bedBy?: string; bedName?: string; createdAt?: Date } = {},
) {
  const bed = await addBed(options.bedBy ?? owner, gardenId, {
    name: options.bedName ?? "Harvest bed",
  });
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
      ...(options.createdAt ? { createdAt: options.createdAt } : {}),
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
  createdAt?: Date,
) {
  const [created] = await db
    .insert(harvest)
    .values({
      plantingId,
      recordedByUserId: userId,
      harvestedAt: new Date(`${day}T12:00:00Z`),
      yieldQuantity: quantity,
      yieldUnit: unit,
      ...(createdAt ? { createdAt } : {}),
    })
    .returning();
  return created!;
}
async function joinedOn(membershipId: string, joinedAt: string) {
  await db
    .update(organizationMembership)
    .set({ joinedAt: new Date(joinedAt) })
    .where(eq(organizationMembership.id, membershipId));
}
async function roleId(name: string) {
  return (await findBuiltInRole(db, name))!.id;
}

it("shows the organization to someone without a personal garden, counting active members only", async () => {
  const caller = await fixtures.user();
  const owner = await fixtures.user();
  const { organization } = await fixtures.organizationWithManager(owner);
  await fixtures.member(organization.id, caller, "Contributor");
  await fixtures.member(organization.id, await fixtures.user(), "Viewer", "invited");
  await fixtures.member(organization.id, await fixtures.user(), "Viewer", "removed");
  await fixtures.organizationGarden(organization.id, owner);

  expect(await getDashboardSummary(caller, "UTC")).toMatchObject({
    gardenCount: 0,
    gardenSnapshot: null,
    latestHarvest: null,
    weeklyYield: [],
    organizationCount: 1,
    community: {
      id: organization.id,
      name: organization.name,
      roleName: "Contributor",
      isOwner: false,
      memberCount: 2,
      workGardenCount: 1,
      viewOnlyGardenCount: 0,
      lastActivity: null,
    },
  });
});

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
    latestHarvest: null,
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
  expect(await getDashboardSummary(caller, "UTC")).toMatchObject({
    organizationCount: 0,
    community: null,
  });
});

it("picks the organization the caller recorded in most recently, else the one joined last", async () => {
  const caller = await fixtures.user();
  const owner = await fixtures.user();
  const { organization: first } = await fixtures.organizationWithManager(owner);
  const { organization: second } = await fixtures.organizationWithManager(owner);
  await joinedOn((await fixtures.member(first.id, caller, "Contributor")).id, "2026-01-01");
  await joinedOn((await fixtures.member(second.id, caller, "Contributor")).id, "2026-02-01");
  const firstGarden = await fixtures.organizationGarden(first.id, owner);
  const secondGarden = await fixtures.organizationGarden(second.id, owner);

  // Nothing recorded yet: the one joined last.
  let result = await getDashboardSummary(caller, "UTC");
  expect(result.organizationCount).toBe(2);
  expect(result.community).toMatchObject({ id: second.id, lastActivity: null });

  // Someone else's records don't count.
  await harvestPlanting(owner, firstGarden.id, "Kale", false, {
    createdAt: new Date("2026-03-05T00:00:00Z"),
  });
  expect((await getDashboardSummary(caller, "UTC")).community?.id).toBe(second.id);

  // A planting the caller added in the first organization.
  const kale = await harvestPlanting(caller, firstGarden.id, "Kale", false, {
    bedBy: owner,
    createdAt: new Date("2026-03-01T00:00:00Z"),
  });
  result = await getDashboardSummary(caller, "UTC");
  expect(result.community).toMatchObject({
    id: first.id,
    lastActivity: { kind: "planting", cropName: "Kale" },
  });
  expect(Date.parse(result.community!.lastActivity!.at)).toBe(Date.parse("2026-03-01T00:00:00Z"));

  // A later observation in the second organization takes over.
  const tomato = await harvestPlanting(owner, secondGarden.id, "Tomato");
  await db.insert(growthObservation).values({
    plantingId: tomato,
    observedAt: new Date("2026-03-02T00:00:00Z"),
    recordedByUserId: caller,
    createdAt: new Date("2026-03-02T00:00:00Z"),
  });
  expect((await getDashboardSummary(caller, "UTC")).community).toMatchObject({
    id: second.id,
    lastActivity: { kind: "observation", cropName: "Tomato" },
  });

  // Then a harvest back in the first.
  await recordHarvest(kale, caller, "2026-03-03", "1", "kg", new Date("2026-03-03T00:00:00Z"));
  expect((await getDashboardSummary(caller, "UTC")).community).toMatchObject({
    id: first.id,
    lastActivity: { kind: "harvest", cropName: "Kale" },
  });
});

it("splits the organization's gardens into ones the caller can work in and can only view", async () => {
  const caller = await fixtures.user();
  const owner = await fixtures.user();
  const { organization } = await fixtures.organizationWithManager(owner);
  const membership = await fixtures.member(organization.id, caller, "Contributor");
  await fixtures.organizationGarden(organization.id, owner);
  const viewOnly = await fixtures.organizationGarden(organization.id, owner);
  const hiddenForCaller = await fixtures.organizationGarden(organization.id, owner);
  const hiddenForRole = await fixtures.organizationGarden(organization.id, owner);
  await setGardenPermission(db, organization.id, {
    organizationMembershipId: membership.id,
    gardenId: viewOnly.id,
    resourceRoleId: await roleId("Viewer"),
  });
  await setGardenPermission(db, organization.id, {
    organizationMembershipId: membership.id,
    gardenId: hiddenForCaller.id,
    resourceRoleId: null,
  });
  await fixtures.hideGardenFromRole(hiddenForRole.id, "Contributor");

  expect((await getDashboardSummary(caller, "UTC")).community).toMatchObject({
    roleName: "Contributor",
    workGardenCount: 1,
    viewOnlyGardenCount: 1,
  });

  // A Viewer sees the gardens their role reaches, all view only.
  const viewer = await fixtures.user();
  await fixtures.member(organization.id, viewer, "Viewer");
  expect((await getDashboardSummary(viewer, "UTC")).community).toMatchObject({
    roleName: "Viewer",
    workGardenCount: 0,
    viewOnlyGardenCount: 4,
  });

  // The owner can work in every garden.
  expect((await getDashboardSummary(owner, "UTC")).community).toMatchObject({
    roleName: "Manager",
    isOwner: true,
    workGardenCount: 4,
    viewOnlyGardenCount: 0,
  });
});

it("ignores what the caller recorded in gardens they can no longer see", async () => {
  const caller = await fixtures.user();
  const owner = await fixtures.user();
  const { organization } = await fixtures.organizationWithManager(owner);
  const membership = await fixtures.member(organization.id, caller, "Contributor");
  const school = await fixtures.organizationGarden(organization.id, owner);
  await harvestPlanting(caller, school.id, "Secret crop", false, { bedBy: owner });
  expect((await getDashboardSummary(caller, "UTC")).community?.lastActivity).toMatchObject({
    cropName: "Secret crop",
  });

  await setGardenPermission(db, organization.id, {
    organizationMembershipId: membership.id,
    gardenId: school.id,
    resourceRoleId: null,
  });

  expect((await getDashboardSummary(caller, "UTC")).community).toMatchObject({
    lastActivity: null,
    workGardenCount: 0,
    viewOnlyGardenCount: 0,
  });
});

it("finds the latest harvest in personal gardens: the latest day, then the latest recorded", async () => {
  const caller = await fixtures.user();
  const other = await fixtures.user();
  const own = await personal(caller, "Back yard");
  const foreign = await personal(other);
  const { organization: org } = await fixtures.organizationWithManager(caller);
  const shared = await fixtures.organizationGarden(org.id, caller);
  const basil = await harvestPlanting(caller, own.id, "Basil", false, { bedName: "Bed A" });
  const carrots = await harvestPlanting(caller, own.id, "Carrot", false, { bedName: "Bed B" });
  await recordHarvest(basil, caller, "2026-01-05", "1", "kg", new Date("2026-01-09T00:00:00Z"));
  const latest = await recordHarvest(
    carrots,
    other,
    "2026-01-06",
    "2.5",
    "bunches",
    new Date("2026-01-06T00:00:00Z"),
  );
  await recordHarvest(basil, caller, "2026-01-06", "3", "kg", new Date("2026-01-05T00:00:00Z"));
  await recordHarvest(await harvestPlanting(other, foreign.id), other, "2026-01-08", "9");
  await recordHarvest(await harvestPlanting(caller, shared.id), caller, "2026-01-08", "9");

  expect((await getDashboardSummary(caller, "UTC")).latestHarvest).toEqual({
    id: latest.id,
    plantingId: carrots,
    cropName: "Carrot",
    variety: null,
    quantity: 2.5,
    unit: "bunches",
    harvestedOn: "2026-01-06",
    gardenName: "Back yard",
    bedName: "Bed B",
  });
});

it("totals Sunday-to-today yields across personal gardens only", async () => {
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
  expect(result.weeklyYield).toEqual([
    { quantity: 2, unit: "bunches" },
    { quantity: 0.8, unit: "kg" },
  ]);
  // Each day from Sunday to today, by weight only: the bunches can't be added to kg.
  expect(result.dailyYield).toEqual([
    { day: "2026-01-04", kg: 0.5 },
    { day: "2026-01-05", kg: 0 },
    { day: "2026-01-06", kg: 0 },
    { day: "2026-01-07", kg: 0.3 },
  ]);
});

it("changes the Sunday boundary by viewer zone without shifting harvest calendar dates", async () => {
  const caller = await fixtures.user(),
    own = await personal(caller);
  const p = await harvestPlanting(caller, own.id);
  await recordHarvest(p, caller, "2026-01-03", "1");
  await recordHarvest(p, caller, "2026-01-04", "2");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-01-04T03:00:00Z"));
  const west = await getDashboardSummary(caller, "America/New_York");
  expect(west.weeklyYield).toEqual([{ quantity: 1, unit: "kg" }]);
  const east = await getDashboardSummary(caller, "Pacific/Kiritimati");
  expect(east.weeklyYield).toEqual([{ quantity: 2, unit: "kg" }]);
});

it("converts weights without combining distinct custom/count units, and is empty outside the week", async () => {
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
  const later = await getDashboardSummary(caller, "UTC");
  expect(later.weeklyYield).toEqual([]);
  // The latest harvest stays, so the app can say nothing was harvested this week.
  expect(later.latestHarvest).toMatchObject({ harvestedOn: "2026-01-07" });
});

it("lists every day of the week with 0 kg for someone without a personal garden", async () => {
  const caller = await fixtures.user();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-01-05T18:00:00Z"));
  expect((await getDashboardSummary(caller, "UTC")).dailyYield).toEqual([
    { day: "2026-01-04", kg: 0 },
    { day: "2026-01-05", kg: 0 },
  ]);
});

it("offers the latest planting in each of the three gardens the caller was most recently active in", async () => {
  const caller = await fixtures.user(),
    other = await fixtures.user();
  const first = await personal(caller, "First");
  const second = await personal(caller, "Second");
  const third = await personal(caller, "Third");
  const fourth = await personal(caller, "Fourth");
  const inFirst = await harvestPlanting(caller, first.id, "Basil", false, {
    createdAt: new Date("2026-01-01T09:00:00Z"),
  });
  // Newer than the plantings in Third and Fourth, but First already has one in the list.
  await harvestPlanting(caller, first.id, "Chard", false, {
    createdAt: new Date("2026-01-05T09:00:00Z"),
  });
  // Finished plantings aren't offered, however recent.
  await harvestPlanting(caller, first.id, "Pea", true, {
    createdAt: new Date("2026-01-07T09:00:00Z"),
  });
  await harvestPlanting(caller, second.id, "Kale", false, {
    createdAt: new Date("2026-01-02T09:00:00Z"),
  });
  const inThird = await harvestPlanting(caller, third.id, "Leek", false, {
    createdAt: new Date("2026-01-03T09:00:00Z"),
  });
  const inFourth = await harvestPlanting(caller, fourth.id, "Okra", false, {
    createdAt: new Date("2026-01-04T09:00:00Z"),
  });
  // Recording on the oldest brings it to the front; someone else's record doesn't count.
  await recordHarvest(inFirst, caller, "2026-01-06", "1", "kg", new Date("2026-01-06T09:00:00Z"));
  await recordHarvest(inThird, other, "2026-01-07", "1", "kg", new Date("2026-01-07T09:00:00Z"));

  const { recentPlantings } = await getDashboardSummary(caller, "UTC");
  expect(recentPlantings.map((p) => p.id)).toEqual([inFirst, inFourth, inThird]);
  expect(recentPlantings[0]).toEqual({
    id: inFirst,
    cropName: "Basil",
    variety: null,
    bedName: "Harvest bed",
    gardenId: first.id,
    gardenName: "First",
  });
});

it("gives one row when all the recent activity is in one garden", async () => {
  const caller = await fixtures.user();
  const own = await personal(caller);
  await harvestPlanting(caller, own.id, "Basil", false, {
    createdAt: new Date("2026-01-01T09:00:00Z"),
  });
  const latest = await harvestPlanting(caller, own.id, "Kale", false, {
    createdAt: new Date("2026-01-02T09:00:00Z"),
  });
  expect((await getDashboardSummary(caller, "UTC")).recentPlantings.map((p) => p.id)).toEqual([
    latest,
  ]);
});

it("leaves out gardens the caller can no longer see, such as after leaving the organization", async () => {
  const caller = await fixtures.user(),
    owner = await fixtures.user();
  const { organization } = await fixtures.organizationWithManager(owner);
  const membership = await fixtures.member(organization.id, caller, "Contributor");
  const shared = await fixtures.organizationGarden(organization.id, owner);
  const planted = await harvestPlanting(caller, shared.id, "Basil", false, { bedBy: owner });
  await recordHarvest(planted, caller, "2026-01-06", "1");
  expect((await getDashboardSummary(caller, "UTC")).recentPlantings.map((p) => p.id)).toEqual([
    planted,
  ]);

  await db
    .update(organizationMembership)
    .set({ status: "removed" })
    .where(eq(organizationMembership.id, membership.id));
  expect((await getDashboardSummary(caller, "UTC")).recentPlantings).toEqual([]);
});
