import { afterEach, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { eq } from "drizzle-orm";
import { garden, organization, planting } from "../../src/db/schema/index.js";
import { getDashboardSummary } from "../../src/services/dashboardService.js";
import { createFixtures } from "./support/fixtures.js";
import { addBed, nextCell } from "./support/beds.js";
const fixtures = createFixtures();
afterEach(() => fixtures.cleanup());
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
