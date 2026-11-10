import { createClient } from "@supabase/supabase-js";
import { eq } from "drizzle-orm";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import app from "../../src/app.js";
import { db } from "../../src/db/index.js";
import { growthObservation, observationMeasurement, planting } from "../../src/db/schema/index.js";
import { supabaseAdmin } from "../../src/lib/supabase.js";
import { setGardenPermission } from "../../src/repositories/gardenPermissionRepository.js";
import { findBuiltInRole } from "../../src/repositories/resourceRoleRepository.js";
import { createGarden } from "../../src/services/gardenService.js";
import { createObservation } from "../../src/services/growthObservationService.js";
import { addBed } from "./support/beds.js";
import { errorStatus } from "./support/errors.js";
import { createFixtures } from "./support/fixtures.js";

// D6HT-39: recording growth observations on a planting (iter.md, Feature 4, User Story 1), with the
// permissions from docs/data-model.md and the fields and status codes from docs/api.md. These go
// through the real app with real sign-ins.

const fixtures = createFixtures();
afterEach(() => fixtures.cleanup());

const MISSING_ID = "00000000-0000-4000-8000-000000000000";
// Planting dates are calendar days stored at noon UTC, as the app sends them.
const PLANTED_AT = "2026-03-15T12:00:00.000Z";
const OBSERVED_AT = "2026-04-14T09:30:00.000Z";
const VALID = {
  observedAt: OBSERVED_AT,
  notes: "Healthy growth",
  measurements: [
    { metricName: "height", value: "18", unit: "cm" },
    { metricName: "leaf_count", value: "11", unit: "count" },
  ],
};

// Signs in the way the mobile app does: publishable key, email and password.
async function tokenFor(userId: string) {
  const { data, error } = await supabaseAdmin.auth.admin.getUserById(userId);
  if (error || !data.user.email) throw error ?? new Error("Test user has no email");
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!publishableKey) throw new Error("`supabase status` reported no publishable key");
  const client = createClient(process.env.SUPABASE_URL ?? "", publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signIn = await client.auth.signInWithPassword({
    email: data.user.email,
    password: "Password1",
  });
  if (signIn.error || !signIn.data.session) throw signIn.error ?? new Error("Sign-in failed");
  return signIn.data.session.access_token;
}

async function recordAs(userId: string, plantingId: string, body: object = VALID) {
  return request(app)
    .post(`/api/v1/plantings/${plantingId}/observations`)
    .set("Authorization", `Bearer ${await tokenFor(userId)}`)
    .send(body);
}

async function listAs(userId: string, plantingId: string, query = "") {
  return request(app)
    .get(`/api/v1/plantings/${plantingId}/observations${query}`)
    .set("Authorization", `Bearer ${await tokenFor(userId)}`);
}

async function viewAs(userId: string, observationId: string) {
  return request(app)
    .get(`/api/v1/observations/${observationId}`)
    .set("Authorization", `Bearer ${await tokenFor(userId)}`);
}

async function addPlanting(bedId: string, userId: string) {
  const [created] = await db
    .insert(planting)
    .values({
      gardenBedId: bedId,
      cropName: "Tomato",
      plantedAt: new Date(PLANTED_AT),
      initialQuantity: "6",
      initialQuantityUnit: "plants",
      createdByUserId: userId,
    })
    .returning();
  if (!created) throw new Error("Failed to create test planting");
  return created;
}

async function observationsOf(plantingId: string) {
  return db.select().from(growthObservation).where(eq(growthObservation.plantingId, plantingId));
}

async function measurementsOf(observationId: string) {
  return db
    .select()
    .from(observationMeasurement)
    .where(eq(observationMeasurement.growthObservationId, observationId));
}

async function personalSetup() {
  const ownerId = await fixtures.user("Maya", "Lopez");
  const garden = await createGarden(ownerId, { name: "Back yard" });
  fixtures.trackGarden(garden.id);
  const bed = await addBed(ownerId, garden.id, { name: "Bed A" });
  const tomato = await addPlanting(bed.id, ownerId);
  return { ownerId, bed, planting: tomato };
}

// An educational organization with one person in each role these rules care about.
async function organizationSetup() {
  const manager = await fixtures.user("Maya", "Lopez");
  const { organization } = await fixtures.organizationWithManager(manager, {
    organizationType: "educational",
  });
  const member = await fixtures.user("Sam", "Chen");
  const contributor = await fixtures.user("Priya", "Nair");
  const student = await fixtures.user("Stu", "Dent");
  const removed = await fixtures.user("Rae", "Gone");
  const outsider = await fixtures.user("Sue", "Stranger");
  await fixtures.member(organization.id, member, "Member");
  await fixtures.member(organization.id, student, "Student");
  await fixtures.member(organization.id, removed, "Member", "removed");
  const contributorMembership = await fixtures.member(organization.id, contributor, "Member");
  const garden = await fixtures.organizationGarden(organization.id, manager);
  const contributorRole = await findBuiltInRole(db, "Contributor");
  if (!contributorRole) throw new Error("Built-in role Contributor is missing");
  await setGardenPermission(db, organization.id, {
    organizationMembershipId: contributorMembership.id,
    gardenId: garden.id,
    resourceRoleId: contributorRole.id,
  });
  const bed = await addBed(manager, garden.id, { name: "Bed A" });
  const tomato = await addPlanting(bed.id, manager);
  return { manager, member, contributor, student, removed, outsider, planting: tomato };
}

describe("recording an observation", () => {
  it("saves the observation and its measurements, recorded by the person signed in", async () => {
    const { ownerId, planting: tomato } = await personalSetup();

    const res = await recordAs(ownerId, tomato.id);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      plantingId: tomato.id,
      observedAt: OBSERVED_AT,
      notes: "Healthy growth",
      recordedByUserId: ownerId,
      measurements: [
        { metricName: "height", value: "18", unit: "cm" },
        { metricName: "leaf_count", value: "11", unit: "count" },
      ],
    });
    const [row] = await observationsOf(tomato.id);
    expect(row).toMatchObject({ id: res.body.id, recordedByUserId: ownerId });
    expect(row?.observedAt).toEqual(new Date(OBSERVED_AT));
    expect(await measurementsOf(res.body.id)).toHaveLength(2);
  });

  it("keeps standard units, custom units, decimals and zero exactly as entered", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const measurements = [
      { metricName: "flowers", value: "0", unit: "blossoms" },
      { metricName: "stem_width", value: "4.25", unit: "mm" },
      { metricName: "weight", value: "1.50", unit: "oz" },
    ];

    const res = await recordAs(ownerId, tomato.id, { observedAt: OBSERVED_AT, measurements });

    expect(res.status).toBe(201);
    expect(res.body.measurements).toMatchObject(measurements);
    const saved = await measurementsOf(res.body.id);
    expect(saved.map(({ metricName, value, unit }) => ({ metricName, value, unit }))).toEqual(
      expect.arrayContaining(measurements),
    );
  });

  it("saves a note-only observation", async () => {
    const { ownerId, planting: tomato } = await personalSetup();

    const res = await recordAs(ownerId, tomato.id, {
      observedAt: OBSERVED_AT,
      notes: "First flowers",
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ notes: "First flowers", measurements: [] });
  });

  it("allows several observations of the same planting", async () => {
    const { ownerId, planting: tomato } = await personalSetup();

    expect((await recordAs(ownerId, tomato.id)).status).toBe(201);
    expect((await recordAs(ownerId, tomato.id)).status).toBe(201);

    expect(await observationsOf(tomato.id)).toHaveLength(2);
  });

  it("accepts an observation made on the morning of the planting day, in a time zone ahead of UTC", async () => {
    const { ownerId, planting: tomato } = await personalSetup();

    const res = await recordAs(ownerId, tomato.id, {
      ...VALID,
      observedAt: "2026-03-15T07:00:00+09:00",
    });

    expect(res.status).toBe(201);
  });

  it("refuses an observation from before the planting date, and saves nothing", async () => {
    const { ownerId, planting: tomato } = await personalSetup();

    const res = await recordAs(ownerId, tomato.id, {
      ...VALID,
      observedAt: "2026-03-13T12:00:00.000Z",
    });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("before the planting date (2026-03-15)");
    expect(await observationsOf(tomato.id)).toEqual([]);
  });

  it("refuses an observation in the future, and saves nothing", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    const res = await recordAs(ownerId, tomato.id, { ...VALID, observedAt: tomorrow });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("Can't be in the future");
    expect(await observationsOf(tomato.id)).toEqual([]);
  });

  it("refuses invalid details with a message naming the field, and saves nothing", async () => {
    const { ownerId, planting: tomato } = await personalSetup();

    const res = await recordAs(ownerId, tomato.id, {
      observedAt: OBSERVED_AT,
      measurements: [{ metricName: "height", value: "-3", unit: "cm" }],
    });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("measurements.0.value");
    expect(await observationsOf(tomato.id)).toEqual([]);
  });

  it("can't be recorded under someone else's name", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const someoneElse = await fixtures.user("Lee", "Park");

    const res = await recordAs(ownerId, tomato.id, { ...VALID, recordedByUserId: someoneElse });

    expect(res.status).toBe(400);
    expect(await observationsOf(tomato.id)).toEqual([]);
  });

  it("saves no part of an observation when a measurement is refused", async () => {
    const { ownerId, planting: tomato } = await personalSetup();

    // The service is called directly to get past the route's checks, so the database refuses it.
    const status = await errorStatus(
      createObservation(ownerId, tomato.id, {
        observedAt: OBSERVED_AT,
        measurements: [
          { metricName: "height", value: "18", unit: "cm" },
          { metricName: "width", value: "-1", unit: "cm" },
        ],
      }),
    );

    expect(status).toBe(500);
    expect(await observationsOf(tomato.id)).toEqual([]);
  });

  it("refuses an id that isn't one, and a planting that doesn't exist", async () => {
    const { ownerId } = await personalSetup();

    expect((await recordAs(ownerId, "nope")).status).toBe(400);
    expect((await recordAs(ownerId, MISSING_ID)).status).toBe(404);
  });
});

describe("who can record an observation", () => {
  it("lets a personal garden's owner, and hides the garden from anyone else", async () => {
    const { planting: tomato, ownerId } = await personalSetup();
    const stranger = await fixtures.user("Sue", "Stranger");

    expect((await recordAs(ownerId, tomato.id)).status).toBe(201);
    const res = await recordAs(stranger, tomato.id);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Planting not found." });
    expect(await observationsOf(tomato.id)).toHaveLength(1);
  });

  it.each([["manager"], ["contributor"]] as const)("lets the organization's %s", async (person) => {
    const people = await organizationSetup();

    const res = await recordAs(people[person], people.planting.id);

    expect(res.status).toBe(201);
    expect(res.body.recordedByUserId).toBe(people[person]);
  });

  it.each([
    ["member", 403],
    ["student", 404],
    ["removed", 404],
    ["outsider", 404],
  ] as const)(
    "refuses the organization's %s with %i, and saves nothing",
    async (person, status) => {
      const people = await organizationSetup();

      const res = await recordAs(people[person], people.planting.id);

      expect(res.status).toBe(status);
      expect(await observationsOf(people.planting.id)).toEqual([]);
    },
  );

  it("checks access before the date, so a hidden planting gives nothing away", async () => {
    const people = await organizationSetup();

    const res = await recordAs(people.outsider, people.planting.id, {
      ...VALID,
      observedAt: "2026-01-01T00:00:00.000Z",
    });

    expect(res.status).toBe(404);
  });
});

describe("listing a planting's observations", () => {
  it("lists them most recently observed first, with their measurements", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    await recordAs(ownerId, tomato.id, { ...VALID, observedAt: "2026-04-01T09:00:00.000Z" });
    await recordAs(ownerId, tomato.id, { ...VALID, observedAt: "2026-05-01T09:00:00.000Z" });
    await recordAs(ownerId, tomato.id, { observedAt: "2026-04-15T09:00:00.000Z", notes: "Note" });

    const res = await listAs(ownerId, tomato.id);

    expect(res.status).toBe(200);
    expect(res.body.items.map((item: { observedAt: string }) => item.observedAt)).toEqual([
      "2026-05-01T09:00:00.000Z",
      "2026-04-15T09:00:00.000Z",
      "2026-04-01T09:00:00.000Z",
    ]);
    expect(res.body.items[0].measurements).toHaveLength(2);
    expect(res.body.items[1].measurements).toEqual([]);
    expect(res.body.nextCursor).toBeNull();
  });

  it("pages through them without repeating or skipping one", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    for (const day of ["01", "02", "03"]) {
      await recordAs(ownerId, tomato.id, { ...VALID, observedAt: `2026-04-${day}T09:00:00.000Z` });
    }

    const seen: string[] = [];
    let query = "?limit=2";
    for (let pageCount = 0; pageCount < 3; pageCount += 1) {
      const res = await listAs(ownerId, tomato.id, query);
      expect(res.status).toBe(200);
      seen.push(...res.body.items.map((item: { observedAt: string }) => item.observedAt));
      if (!res.body.nextCursor) break;
      query = `?limit=2&cursor=${res.body.nextCursor}`;
    }

    expect(seen).toEqual([
      "2026-04-03T09:00:00.000Z",
      "2026-04-02T09:00:00.000Z",
      "2026-04-01T09:00:00.000Z",
    ]);
  });

  it("shows only the planting that was asked for", async () => {
    const { ownerId, bed, planting: tomato } = await personalSetup();
    const basil = await addPlanting(bed.id, ownerId);
    await recordAs(ownerId, basil.id);

    const res = await listAs(ownerId, tomato.id);

    expect(res.body.items).toEqual([]);
  });

  it("lets someone who can only view, and hides the planting from anyone without access", async () => {
    const people = await organizationSetup();
    await recordAs(people.manager, people.planting.id);

    expect((await listAs(people.member, people.planting.id)).body.items).toHaveLength(1);
    expect((await listAs(people.student, people.planting.id)).status).toBe(404);
    expect((await listAs(people.outsider, people.planting.id)).status).toBe(404);
  });
});

describe("seeing one observation", () => {
  it("returns it with its measurements", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const created = await recordAs(ownerId, tomato.id);

    const res = await viewAs(ownerId, created.body.id);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(created.body);
  });

  it("lets someone who can only view", async () => {
    const people = await organizationSetup();
    const created = await recordAs(people.manager, people.planting.id);

    expect((await viewAs(people.member, created.body.id)).status).toBe(200);
  });

  it("tells someone without access the same as for an observation that doesn't exist", async () => {
    const people = await organizationSetup();
    const created = await recordAs(people.manager, people.planting.id);

    const hidden = await viewAs(people.outsider, created.body.id);
    const missing = await viewAs(people.outsider, MISSING_ID);

    expect(hidden.status).toBe(404);
    expect(hidden.body).toEqual(missing.body);
    expect(hidden.body).toEqual({ error: "Observation not found." });
  });

  it("refuses an id that isn't one", async () => {
    const { ownerId } = await personalSetup();

    expect((await viewAs(ownerId, "nope")).status).toBe(400);
  });
});
