import { inArray } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import {
  classroom,
  classroomActivity,
  garden,
  gardenBed,
  growthObservation,
  harvest,
  organization,
  organizationMembership,
  planting,
} from "../../src/db/schema/index.js";
import { writeHarvestReport } from "../../src/lib/harvestReportFile.js";
import { LIMIT_MESSAGES, LIMITS } from "../../src/lib/limits.js";
import { findBuiltInRole } from "../../src/repositories/resourceRoleRepository.js";
import { createActivity } from "../../src/services/classroomActivityService.js";
import { createClassroom } from "../../src/services/classroomService.js";
import { createGardenBed } from "../../src/services/gardenBedService.js";
import { createGarden } from "../../src/services/gardenService.js";
import { createObservation } from "../../src/services/growthObservationService.js";
import { importHarvestReport } from "../../src/services/harvestReportService.js";
import { createHarvest } from "../../src/services/harvestService.js";
import {
  createOrganizationInvite,
  redeemOrganizationInvite,
} from "../../src/services/organizationInviteService.js";
import { transferOwnership } from "../../src/services/organizationMemberService.js";
import { createOrganization } from "../../src/services/organizationService.js";
import { addBed, createPlanting } from "./support/beds.js";
import { createFixtures } from "./support/fixtures.js";
import { inDays } from "./support/school.js";

// Each test fills a count to its limit straight in the database, since only the count matters, then
// checks that the next one through the service is refused.

const fixtures = createFixtures();
const fillerOrganizations: string[] = [];

afterEach(async () => {
  const ids = fillerOrganizations.splice(0);
  if (ids.length > 0) await db.delete(organization).where(inArray(organization.id, ids));
  await fixtures.cleanup();
});

const PLANTED_AT = "2026-04-01T12:00:00.000Z";
const TOMATO = {
  cropName: "Tomato",
  plantedAt: PLANTED_AT,
  initialQuantity: "6",
  initialQuantityUnit: "plants",
};

async function refusal(promise: Promise<unknown>) {
  await expect(promise).rejects.toMatchObject({ status: 409 });
  return promise.catch((error: Error) => error.message);
}

// Organizations owned by ownerId, with userId (when given) an active Viewer of each.
async function fillOrganizations(n: number, ownerId: string, memberId?: string) {
  const rows = await db
    .insert(organization)
    .values(
      Array.from({ length: n }, (_, i) => ({
        name: `Filler ${i}`,
        organizationType: "standard" as const,
        ownerUserId: ownerId,
        createdByUserId: ownerId,
      })),
    )
    .returning({ id: organization.id });
  fillerOrganizations.push(...rows.map((row) => row.id));
  if (memberId) {
    const viewer = await findBuiltInRole(db, "Viewer");
    await db.insert(organizationMembership).values(
      rows.map((row) => ({
        organizationId: row.id,
        userId: memberId,
        resourceRoleId: viewer!.id,
        status: "active" as const,
        joinedAt: new Date(),
      })),
    );
  }
}

async function personalGarden(ownerId: string) {
  const created = await createGarden(ownerId, { name: "My garden" });
  fixtures.trackGarden(created.id);
  return created;
}

async function plantingSetup() {
  const ownerId = await fixtures.user();
  const g = await personalGarden(ownerId);
  const bed = await addBed(ownerId, g.id, { name: "Bed A" });
  const tomato = await createPlanting(ownerId, bed.id, TOMATO);
  return { ownerId, bed, tomato };
}

describe("organization limits", () => {
  it("stops a person owning more organizations", async () => {
    const userId = await fixtures.user();
    await fillOrganizations(LIMITS.ownedOrganizationsPerPerson, userId);
    const message = await refusal(
      createOrganization(userId, { name: "One more", organizationType: "standard" }),
    );
    expect(message).toBe(LIMIT_MESSAGES.ownedOrganizations);
  });

  it("stops a person creating or joining past their membership limit", async () => {
    const userId = await fixtures.user();
    const otherId = await fixtures.user();
    await fillOrganizations(LIMITS.organizationsPerPerson, otherId, userId);
    expect(
      await refusal(createOrganization(userId, { name: "Mine", organizationType: "standard" })),
    ).toBe(LIMIT_MESSAGES.organizations);

    const { organization: club } = await fixtures.organizationWithManager(otherId);
    const viewer = await findBuiltInRole(db, "Viewer");
    const invite = await createOrganizationInvite(otherId, club.id, {
      resourceRoleId: viewer!.id,
    });
    expect(await refusal(redeemOrganizationInvite(userId, invite.token))).toBe(
      LIMIT_MESSAGES.organizations,
    );
  });

  it("won't hand an organization to someone who already owns the most", async () => {
    const ownerId = await fixtures.user();
    const nextId = await fixtures.user();
    const { organization: club } = await fixtures.organizationWithManager(ownerId);
    const membership = await fixtures.member(club.id, nextId);
    await fillOrganizations(LIMITS.ownedOrganizationsPerPerson, nextId);
    expect(await refusal(transferOwnership(ownerId, club.id, membership.id))).toBe(
      LIMIT_MESSAGES.newOwnerFull,
    );
  });
});

describe("garden limits", () => {
  it("stops personal and organization gardens at the limit", async () => {
    const userId = await fixtures.user();
    const { organization: club } = await fixtures.organizationWithManager(userId);
    const rows = await db
      .insert(garden)
      .values([
        ...Array.from({ length: LIMITS.gardensPerOwner }, (_, i) => ({
          name: `Mine ${i}`,
          ownerUserId: userId,
          createdByUserId: userId,
        })),
        ...Array.from({ length: LIMITS.gardensPerOwner }, (_, i) => ({
          name: `Club ${i}`,
          organizationId: club.id,
          createdByUserId: userId,
        })),
      ])
      .returning({ id: garden.id });
    rows.forEach((row) => fixtures.trackGarden(row.id));

    expect(await refusal(createGarden(userId, { name: "Another" }))).toBe(
      LIMIT_MESSAGES.personalGardens,
    );
    expect(await refusal(createGarden(userId, { name: "Another", organizationId: club.id }))).toBe(
      LIMIT_MESSAGES.organizationGardens,
    );
  });

  it("stops beds at the limit", async () => {
    const userId = await fixtures.user();
    const g = await personalGarden(userId);
    await db.insert(gardenBed).values(
      Array.from({ length: LIMITS.bedsPerGarden }, (_, i) => ({
        gardenId: g.id,
        name: `Bed ${i}`,
        gridRows: 1,
        gridColumns: 1,
        createdByUserId: userId,
      })),
    );
    expect(
      await refusal(
        createGardenBed(userId, g.id, { name: "One more", gridRows: 1, gridColumns: 1 }),
      ),
    ).toBe(LIMIT_MESSAGES.beds);
  });

  it("stops plantings at the limit, counting finished ones", async () => {
    const { ownerId, bed } = await plantingSetup();
    await db.insert(planting).values(
      Array.from({ length: LIMITS.plantingsPerBed - 1 }, () => ({
        ...TOMATO,
        plantedAt: new Date(PLANTED_AT),
        gardenBedId: bed.id,
        gridRow: 5,
        gridColumn: 5,
        status: "completed" as const,
        endedAt: new Date(PLANTED_AT),
        createdByUserId: ownerId,
      })),
    );
    expect(await refusal(createPlanting(ownerId, bed.id, TOMATO))).toBe(LIMIT_MESSAGES.plantings);
  });
});

describe("planting record limits", () => {
  it("stops observations and harvests at the limit", async () => {
    const { ownerId, tomato } = await plantingSetup();
    const at = new Date("2026-05-01T12:00:00.000Z");
    await db.insert(growthObservation).values(
      Array.from({ length: LIMITS.recordsPerPlanting }, () => ({
        plantingId: tomato.id,
        observedAt: at,
        recordedByUserId: ownerId,
      })),
    );
    await db.insert(harvest).values(
      Array.from({ length: LIMITS.recordsPerPlanting }, () => ({
        plantingId: tomato.id,
        harvestedAt: at,
        yieldQuantity: "1",
        yieldUnit: "kg",
        recordedByUserId: ownerId,
      })),
    );

    expect(
      await refusal(
        createObservation(ownerId, tomato.id, {
          observedAt: at.toISOString(),
          measurements: [],
          photos: [],
        }),
      ),
    ).toBe(LIMIT_MESSAGES.observations);
    expect(
      await refusal(
        createHarvest(ownerId, tomato.id, {
          harvestedAt: at.toISOString(),
          yieldQuantity: "1",
          yieldUnit: "kg",
          photos: [],
        }),
      ),
    ).toBe(LIMIT_MESSAGES.harvests);
  });
});

describe("classroom limits", () => {
  it("stops classes and activities at the limit", async () => {
    const userId = await fixtures.user();
    const { organization: school } = await fixtures.organizationWithManager(userId, {
      organizationType: "educational",
    });
    const biology = await createClassroom(userId, school.id, { name: "Biology" });
    await db.insert(classroom).values(
      Array.from({ length: LIMITS.classroomsPerOrganization - 1 }, (_, i) => ({
        organizationId: school.id,
        name: `Class ${i}`,
        createdByUserId: userId,
      })),
    );
    expect(await refusal(createClassroom(userId, school.id, { name: "One more" }))).toBe(
      LIMIT_MESSAGES.classrooms,
    );

    await db.insert(classroomActivity).values(
      Array.from({ length: LIMITS.activitiesPerClassroom }, (_, i) => ({
        classroomId: biology.id,
        title: `Activity ${i}`,
        instructions: "Look at the plants.",
        dueAt: new Date(inDays(7)),
        createdByUserId: userId,
      })),
    );
    expect(
      await refusal(
        createActivity(userId, biology.id, {
          title: "One more",
          instructions: "Look at the plants.",
          dueAt: inDays(7),
          requirements: [],
        }),
      ),
    ).toBe(LIMIT_MESSAGES.activities);
  });
});

describe("spreadsheet import limits", () => {
  it("refuses a spreadsheet with more beds than a garden can have", async () => {
    const userId = await fixtures.user();
    const beds = Array.from({ length: LIMITS.bedsPerGarden + 1 }, (_, i) => [
      "",
      `Bed ${i}`,
      "",
      "1",
      "1",
    ]);
    const file = await writeHarvestReport(
      "csv",
      "Big garden",
      { from: "2026-05-01", to: "2026-05-31" },
      [],
      beds,
      1,
    );
    const result = await importHarvestReport(userId, { mode: "new", format: "csv" }, file, true);
    expect(result.gardenId).toBeNull();
    expect(result.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ message: LIMIT_MESSAGES.beds })]),
    );
  });

  it("won't start a new garden for someone with the most personal gardens", async () => {
    const userId = await fixtures.user();
    const rows = await db
      .insert(garden)
      .values(
        Array.from({ length: LIMITS.gardensPerOwner }, (_, i) => ({
          name: `Mine ${i}`,
          ownerUserId: userId,
          createdByUserId: userId,
        })),
      )
      .returning({ id: garden.id });
    rows.forEach((row) => fixtures.trackGarden(row.id));
    const file = await writeHarvestReport(
      "csv",
      "One more",
      { from: "2026-05-01", to: "2026-05-31" },
      [],
      [["", "Bed A", "", "1", "1"]],
      1,
    );
    expect(
      await refusal(importHarvestReport(userId, { mode: "new", format: "csv" }, file, false)),
    ).toBe(LIMIT_MESSAGES.personalGardens);
  });
});
