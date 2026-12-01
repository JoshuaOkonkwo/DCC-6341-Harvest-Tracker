import { afterEach, expect, it, vi } from "vitest";
import { db } from "../../src/db/index.js";
import { growthObservation, harvest, planting } from "../../src/db/schema/index.js";
import { getOrganizationMonth } from "../../src/services/organizationMonthService.js";
import { addBed, nextCell } from "./support/beds.js";
import { createFixtures } from "./support/fixtures.js";

const fixtures = createFixtures();
afterEach(async () => {
  vi.useRealTimers();
  await fixtures.cleanup();
});

// A planting on `plantedOn`, with a harvest and an observation on `recordedOn`.
async function activity(userId: string, gardenId: string, plantedOn: string, recordedOn: string) {
  const bed = await addBed(userId, gardenId, { name: `Bed ${plantedOn}` });
  const [created] = await db
    .insert(planting)
    .values({
      gardenBedId: bed.id,
      ...nextCell(bed.id),
      cropName: "Basil",
      plantedAt: new Date(`${plantedOn}T12:00:00Z`),
      initialQuantity: "10",
      initialQuantityUnit: "plants",
      createdByUserId: userId,
    })
    .returning();
  await db.insert(harvest).values({
    plantingId: created!.id,
    recordedByUserId: userId,
    harvestedAt: new Date(`${recordedOn}T12:00:00Z`),
    yieldQuantity: "1",
    yieldUnit: "kg",
  });
  await db.insert(growthObservation).values({
    plantingId: created!.id,
    observedAt: new Date(`${recordedOn}T15:00:00Z`),
    recordedByUserId: userId,
  });
}

it("counts this month's records in the gardens the caller can see", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-06-20T18:00:00Z"));
  const manager = await fixtures.user();
  const viewer = await fixtures.user();
  const { organization } = await fixtures.organizationWithManager(manager);
  await fixtures.member(organization.id, viewer, "Viewer");
  const shared = await fixtures.organizationGarden(organization.id, manager);
  const hidden = await fixtures.organizationGarden(organization.id, manager);
  await fixtures.hideGardenFromRole(hidden.id, "Viewer");

  await activity(manager, shared.id, "2026-06-02", "2026-06-10");
  await activity(manager, shared.id, "2026-05-20", "2026-05-31");
  await activity(manager, hidden.id, "2026-06-03", "2026-06-11");

  expect(await getOrganizationMonth(viewer, organization.id, "UTC")).toEqual({
    from: "2026-06-01",
    harvests: 1,
    observations: 1,
    plantings: 1,
  });
  expect(await getOrganizationMonth(manager, organization.id, "UTC")).toMatchObject({
    harvests: 2,
    observations: 2,
    plantings: 2,
  });
});

it("reads observations in the viewer's time zone", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-06-20T18:00:00Z"));
  const manager = await fixtures.user();
  const { organization } = await fixtures.organizationWithManager(manager);
  const shared = await fixtures.organizationGarden(organization.id, manager);
  // Observed at 15:00 UTC on 31 May, which is already 1 June in Auckland.
  await activity(manager, shared.id, "2026-05-01", "2026-05-31");

  const inAuckland = await getOrganizationMonth(manager, organization.id, "Pacific/Auckland");
  expect(inAuckland).toMatchObject({ harvests: 0, observations: 1, plantings: 0 });
});

it("hides the organization from people who aren't in it", async () => {
  const manager = await fixtures.user();
  const outsider = await fixtures.user();
  const { organization } = await fixtures.organizationWithManager(manager);

  await expect(getOrganizationMonth(outsider, organization.id, "UTC")).rejects.toMatchObject({
    status: 404,
  });
});
