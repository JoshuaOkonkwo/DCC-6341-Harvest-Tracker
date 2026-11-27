import { createClient } from "@supabase/supabase-js";
import { eq, inArray, like, or } from "drizzle-orm";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import app from "../../src/app.js";
import { db } from "../../src/db/index.js";
import {
  capability,
  gardenRoleOverride,
  growthObservation,
  observationMeasurement,
  photo,
  planting,
  resourceRole,
  roleCapability,
  storedFile,
} from "../../src/db/schema/index.js";
import { PHOTO_BUCKET } from "../../src/lib/photoStorage.js";
import { supabaseAdmin } from "../../src/lib/supabase.js";
import { setGardenPermission } from "../../src/repositories/gardenPermissionRepository.js";
import { findBuiltInRole } from "../../src/repositories/resourceRoleRepository.js";
import { createGarden } from "../../src/services/gardenService.js";
import { createObservation } from "../../src/services/growthObservationService.js";
import { attachPhoto, listPhotos, startPhotoUpload } from "../../src/services/photoService.js";
import { addBed, nextCell } from "./support/beds.js";
import { errorStatus } from "./support/errors.js";
import { createFixtures } from "./support/fixtures.js";

// D6HT-39: recording growth observations on a planting (iter.md, Feature 4, User Story 1), with the
// permissions from docs/data-model.md and the fields and status codes from docs/api.md. These go
// through the real app with real sign-ins.

const fixtures = createFixtures();
const plantingIds: string[] = [];

// Stored files outlive the gardens fixtures removes, and would stop their users being deleted, so
// they and their Storage files go first.
afterEach(async () => {
  const ids = plantingIds.splice(0);
  if (ids.length > 0) {
    const folders = ids.map((id) => like(storedFile.storageObjectKey, `plantings/${id}/%`));
    const files = await db
      .select()
      .from(storedFile)
      .where(or(...folders));
    if (files.length > 0) {
      const fileIds = files.map((file) => file.id);
      await db.delete(photo).where(inArray(photo.storedFileId, fileIds));
      await db.delete(storedFile).where(inArray(storedFile.id, fileIds));
      await supabaseAdmin.storage
        .from(PHOTO_BUCKET)
        .remove(files.map((file) => file.storageObjectKey));
    }
  }
  await fixtures.cleanup();
});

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
      ...nextCell(bedId),
      cropName: "Tomato",
      plantedAt: new Date(PLANTED_AT),
      initialQuantity: "6",
      initialQuantityUnit: "plants",
      createdByUserId: userId,
    })
    .returning();
  if (!created) throw new Error("Failed to create test planting");
  plantingIds.push(created.id);
  return created;
}

const IMAGE = Buffer.from("not really an image, but Storage only checks the declared type");
const PNG_DETAILS = {
  filename: "leaf.png",
  mediaType: "image/png" as const,
  byteSize: IMAGE.length,
};

// Starts an upload on the planting and, unless told not to, sends the file the way the app does.
async function uploadPhoto(userId: string, plantingId: string, { send = true } = {}) {
  const { storedFileId, uploadUrl } = await startPhotoUpload(userId, plantingId, PNG_DETAILS);
  if (send) {
    const res = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "image/png" },
      body: new Uint8Array(IMAGE),
    });
    if (!res.ok) throw new Error(`Upload failed: ${res.status} ${await res.text()}`);
  }
  return storedFileId;
}

async function photosOf(observationId: string) {
  return db.select().from(photo).where(eq(photo.growthObservationId, observationId));
}

async function fileExists(storedFileId: string) {
  const [file] = await db.select().from(storedFile).where(eq(storedFile.id, storedFileId));
  if (!file) return false;
  const { data } = await supabaseAdmin.storage.from(PHOTO_BUCKET).exists(file.storageObjectKey);
  return data;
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

// An organization with one person in each role these rules care about. The garden is hidden from
// Contributors, so noAccess is a member who can't see it.
async function organizationSetup() {
  const manager = await fixtures.user("Maya", "Lopez");
  const { organization } = await fixtures.organizationWithManager(manager);
  const viewer = await fixtures.user("Sam", "Chen");
  const contributor = await fixtures.user("Priya", "Nair");
  const noAccess = await fixtures.user("Stu", "Dent");
  const removed = await fixtures.user("Rae", "Gone");
  const outsider = await fixtures.user("Sue", "Stranger");
  await fixtures.member(organization.id, viewer, "Viewer");
  await fixtures.member(organization.id, noAccess, "Contributor");
  await fixtures.member(organization.id, removed, "Viewer", "removed");
  const contributorMembership = await fixtures.member(organization.id, contributor, "Viewer");
  const garden = await fixtures.organizationGarden(organization.id, manager);
  await fixtures.hideGardenFromRole(garden.id, "Contributor");
  const contributorRole = await findBuiltInRole(db, "Contributor");
  if (!contributorRole) throw new Error("Built-in role Contributor is missing");
  await setGardenPermission(db, organization.id, {
    organizationMembershipId: contributorMembership.id,
    gardenId: garden.id,
    resourceRoleId: contributorRole.id,
  });
  // No built-in role records observations without adding photos, so this one is made for the test.
  const observer = await fixtures.user("Obi", "Server");
  const observerMembership = await fixtures.member(organization.id, observer, "Viewer");
  const [observerRole] = await db
    .insert(resourceRole)
    .values({ organizationId: organization.id, name: "Observer" })
    .returning();
  if (!observerRole) throw new Error("Failed to create test role");
  const keys = await db
    .select({ id: capability.id })
    .from(capability)
    .where(inArray(capability.key, ["view", "add_observation"]));
  await db
    .insert(roleCapability)
    .values(keys.map(({ id }) => ({ resourceRoleId: observerRole.id, capabilityId: id })));
  await setGardenPermission(db, organization.id, {
    organizationMembershipId: observerMembership.id,
    gardenId: garden.id,
    resourceRoleId: observerRole.id,
  });
  const bed = await addBed(manager, garden.id, { name: "Bed A" });
  const tomato = await addPlanting(bed.id, manager);
  return { manager, viewer, contributor, noAccess, removed, outsider, observer, planting: tomato };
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

  it("lists the common measurements first, in the app's order, then the rest by name", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const measurements = [
      { metricName: "root depth", value: "7", unit: "cm" },
      { metricName: "fruit count", value: "3", unit: "count" },
      { metricName: "Width", value: "20", unit: "cm" },
      { metricName: "aroma", value: "4", unit: "score" },
      { metricName: "height", value: "18", unit: "cm" },
    ];
    const order = ["height", "Width", "fruit count", "aroma", "root depth"];

    const res = await recordAs(ownerId, tomato.id, { ...VALID, measurements });
    const viewed = await viewAs(ownerId, res.body.id);

    const names = (body: { measurements: { metricName: string }[] }) =>
      body.measurements.map((m) => m.metricName);
    expect(names(res.body)).toEqual(order);
    expect(names(viewed.body)).toEqual(order);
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
        photos: [],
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
    ["viewer", 403],
    ["noAccess", 404],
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

    expect((await listAs(people.viewer, people.planting.id)).body.items).toHaveLength(1);
    expect((await listAs(people.noAccess, people.planting.id)).status).toBe(404);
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

    expect((await viewAs(people.viewer, created.body.id)).status).toBe(200);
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

describe("photos on an observation", () => {
  it("attaches uploaded photos, with links that open them", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const first = await uploadPhoto(ownerId, tomato.id);
    const second = await uploadPhoto(ownerId, tomato.id);

    const res = await recordAs(ownerId, tomato.id, {
      ...VALID,
      photos: [{ storedFileId: first, caption: "Top view" }, { storedFileId: second }],
    });

    expect(res.status).toBe(201);
    expect(res.body.photos).toHaveLength(2);
    expect(res.body.photos[0]).toMatchObject({
      caption: "Top view",
      mediaType: "image/png",
      uploadedByUserId: ownerId,
    });
    expect(res.body.photos[0]).not.toHaveProperty("storageObjectKey");
    const opened = await fetch(res.body.photos[0].url);
    expect(opened.ok).toBe(true);
    const rows = await photosOf(res.body.id);
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row.plantingId).toBeNull();
  });

  it("keeps photos added together in the order they were sent", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const captions = ["First", "Second", "Third", "Fourth"];
    const files = [];
    for (const _caption of captions) files.push(await uploadPhoto(ownerId, tomato.id));

    const res = await recordAs(ownerId, tomato.id, {
      ...VALID,
      photos: files.map((storedFileId, index) => ({ storedFileId, caption: captions[index] })),
    });
    const read = await viewAs(ownerId, res.body.id);

    expect(res.body.photos.map((p: { caption: string }) => p.caption)).toEqual(captions);
    expect(read.body.photos.map((p: { caption: string }) => p.caption)).toEqual(captions);
  });

  it("saves a photo-only observation", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const file = await uploadPhoto(ownerId, tomato.id);

    const res = await recordAs(ownerId, tomato.id, {
      observedAt: OBSERVED_AT,
      photos: [{ storedFileId: file }],
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ notes: null, measurements: [] });
    expect(res.body.photos).toHaveLength(1);
  });

  it("includes the photos when the observation is listed or read", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const file = await uploadPhoto(ownerId, tomato.id);
    const created = await recordAs(ownerId, tomato.id, {
      ...VALID,
      photos: [{ storedFileId: file }],
    });

    const listed = await listAs(ownerId, tomato.id);
    const read = await viewAs(ownerId, created.body.id);

    expect(listed.body.items[0].photos).toHaveLength(1);
    expect(listed.body.items[0].photos[0].id).toBe(created.body.photos[0].id);
    expect(read.body.photos[0].id).toBe(created.body.photos[0].id);
    expect(read.body.photos[0].url).toEqual(expect.any(String));
  });

  it("keeps an observation's photos out of the planting's own photos", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const file = await uploadPhoto(ownerId, tomato.id);
    await recordAs(ownerId, tomato.id, { ...VALID, photos: [{ storedFileId: file }] });

    expect((await listPhotos(ownerId, tomato.id, { limit: 20 })).items).toEqual([]);
  });

  it("refuses a photo that hasn't finished uploading, and saves nothing", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const file = await uploadPhoto(ownerId, tomato.id, { send: false });

    const res = await recordAs(ownerId, tomato.id, { ...VALID, photos: [{ storedFileId: file }] });

    expect(res.status).toBe(409);
    expect(await observationsOf(tomato.id)).toEqual([]);
  });

  it("refuses a photo already attached elsewhere, and saves nothing", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const file = await uploadPhoto(ownerId, tomato.id);
    await attachPhoto(ownerId, tomato.id, { storedFileId: file });

    const res = await recordAs(ownerId, tomato.id, { ...VALID, photos: [{ storedFileId: file }] });

    expect(res.status).toBe(409);
    expect(await observationsOf(tomato.id)).toEqual([]);
  });

  it("refuses someone else's upload, and saves nothing", async () => {
    const people = await organizationSetup();
    const managersUpload = await uploadPhoto(people.manager, people.planting.id);
    const contributorsOwn = await uploadPhoto(people.contributor, people.planting.id);

    const res = await recordAs(people.contributor, people.planting.id, {
      ...VALID,
      photos: [{ storedFileId: contributorsOwn }, { storedFileId: managersUpload }],
    });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Photo upload not found." });
    expect(await observationsOf(people.planting.id)).toEqual([]);
    expect(await fileExists(contributorsOwn)).toBe(true);
  });

  it("refuses an upload started for another planting, and saves nothing", async () => {
    const { ownerId, bed, planting: tomato } = await personalSetup();
    const basil = await addPlanting(bed.id, ownerId);
    const basilsUpload = await uploadPhoto(ownerId, basil.id);

    const res = await recordAs(ownerId, tomato.id, {
      ...VALID,
      photos: [{ storedFileId: basilsUpload }],
    });

    expect(res.status).toBe(404);
    expect(await observationsOf(tomato.id)).toEqual([]);
  });

  it("needs upload_photo as well as add_observation to include photos", async () => {
    const people = await organizationSetup();
    const file = await uploadPhoto(people.manager, people.planting.id);

    const withPhoto = await recordAs(people.observer, people.planting.id, {
      ...VALID,
      photos: [{ storedFileId: file }],
    });
    const withoutPhoto = await recordAs(people.observer, people.planting.id);

    expect(withPhoto.status).toBe(403);
    expect(withPhoto.body).toEqual({
      error: "You do not have permission to add photos to this planting.",
    });
    expect(withoutPhoto.status).toBe(201);
  });

  it("lets a contributor attach their own uploads", async () => {
    const people = await organizationSetup();
    const file = await uploadPhoto(people.contributor, people.planting.id);

    const res = await recordAs(people.contributor, people.planting.id, {
      ...VALID,
      photos: [{ storedFileId: file }],
    });

    expect(res.status).toBe(201);
  });

  it("can be deleted by the person who added it", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const file = await uploadPhoto(ownerId, tomato.id);
    const created = await recordAs(ownerId, tomato.id, {
      ...VALID,
      photos: [{ storedFileId: file }],
    });

    const res = await request(app)
      .delete(`/api/v1/photos/${created.body.photos[0].id}`)
      .set("Authorization", `Bearer ${await tokenFor(ownerId)}`);

    expect(res.status).toBe(204);
    expect(await photosOf(created.body.id)).toEqual([]);
    expect(await fileExists(file)).toBe(false);
  });

  it("hides an observation's photo from someone who can't see the garden", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const stranger = await fixtures.user("Sue", "Stranger");
    const file = await uploadPhoto(ownerId, tomato.id);
    const created = await recordAs(ownerId, tomato.id, {
      ...VALID,
      photos: [{ storedFileId: file }],
    });

    const res = await request(app)
      .delete(`/api/v1/photos/${created.body.photos[0].id}`)
      .set("Authorization", `Bearer ${await tokenFor(stranger)}`);

    expect(res.status).toBe(404);
    expect(await photosOf(created.body.id)).toHaveLength(1);
  });

  it("removes the photos' files when the planting is deleted", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const file = await uploadPhoto(ownerId, tomato.id);
    const created = await recordAs(ownerId, tomato.id, {
      ...VALID,
      photos: [{ storedFileId: file }],
    });

    const res = await request(app)
      .delete(`/api/v1/plantings/${tomato.id}`)
      .set("Authorization", `Bearer ${await tokenFor(ownerId)}`);

    expect(res.status).toBe(204);
    expect(await photosOf(created.body.id)).toEqual([]);
    expect(await fileExists(file)).toBe(false);
  });
});

// D6HT-41: who can't record or see observations, now that gardens can be public and access can be
// changed per garden (owners, role access, and member overrides). The changes are made through the
// API, as an owner would in the app.

const NO_PERMISSION = { error: "You do not have permission to add observations to this planting." };
const PLANTING_NOT_FOUND = { error: "Planting not found." };
const OBSERVATION_NOT_FOUND = { error: "Observation not found." };

// Any other request, as the person signed in. Fails the test if the API refuses it.
async function sendAs(
  userId: string,
  method: "patch" | "put" | "delete",
  path: string,
  body?: object,
) {
  const res = await request(app)
    [method](`/api/v1${path}`)
    .set("Authorization", `Bearer ${await tokenFor(userId)}`)
    .send(body);
  if (res.status >= 400) throw new Error(`${method} ${path} failed: ${res.status} ${res.text}`);
  return res;
}

async function builtInRoleId(name: string) {
  const role = await findBuiltInRole(db, name);
  if (!role) throw new Error(`Built-in role ${name} is missing`);
  return role.id;
}

// A standard organization: its owner (who created it), a Manager who isn't the owner, a Contributor,
// a Viewer, and someone outside it, with one planting in one of its gardens.
async function standardSetup() {
  const owner = await fixtures.user("Olu", "Owner");
  const { organization } = await fixtures.organizationWithManager(owner);
  const manager = await fixtures.user("Mia", "Manager");
  const contributor = await fixtures.user("Cal", "Contributor");
  const viewer = await fixtures.user("Vic", "Viewer");
  const outsider = await fixtures.user("Sue", "Stranger");
  await fixtures.member(organization.id, manager, "Manager");
  const contributorMembership = await fixtures.member(organization.id, contributor, "Contributor");
  await fixtures.member(organization.id, viewer, "Viewer");
  const garden = await fixtures.organizationGarden(organization.id, owner);
  const bed = await addBed(owner, garden.id, { name: "Bed A" });
  const tomato = await addPlanting(bed.id, owner);
  return {
    owner,
    manager,
    contributor,
    viewer,
    outsider,
    contributorMembership,
    garden,
    planting: tomato,
  };
}

describe("observations on a public garden", () => {
  // A personal garden with one observation, then made public by its owner.
  async function publicSetup() {
    const setup = await personalSetup();
    const stranger = await fixtures.user("Sue", "Stranger");
    const recorded = await recordAs(setup.ownerId, setup.planting.id);
    await sendAs(setup.ownerId, "patch", `/gardens/${setup.bed.gardenId}`, { isPublic: true });
    return { ...setup, stranger, gardenId: setup.bed.gardenId, observationId: recorded.body.id };
  }

  it("lets anyone signed in see its observations", async () => {
    const { stranger, planting: tomato, observationId } = await publicSetup();

    const listed = await listAs(stranger, tomato.id);
    const seen = await viewAs(stranger, observationId);

    expect(listed.status).toBe(200);
    expect(listed.body.items.map((o: { id: string }) => o.id)).toEqual([observationId]);
    expect(seen.status).toBe(200);
    expect(seen.body.notes).toBe("Healthy growth");
  });

  it("refuses an observation from someone who can only see it, with 403, and saves nothing", async () => {
    const { stranger, planting: tomato } = await publicSetup();

    const res = await recordAs(stranger, tomato.id, { ...VALID, notes: "Not mine to add" });

    expect(res.status).toBe(403);
    expect(res.body).toEqual(NO_PERMISSION);
    expect(await observationsOf(tomato.id)).toHaveLength(1);
  });

  it("refuses an organization garden's outsider and Viewer alike once it's public", async () => {
    const people = await standardSetup();
    await sendAs(people.owner, "patch", `/gardens/${people.garden.id}`, { isPublic: true });

    for (const person of [people.outsider, people.viewer]) {
      const res = await recordAs(person, people.planting.id);
      expect(res.status).toBe(403);
      expect(res.body).toEqual(NO_PERMISSION);
    }
    expect(await observationsOf(people.planting.id)).toEqual([]);
  });

  it("hides its observations again once it's made private", async () => {
    const { ownerId, stranger, planting: tomato, gardenId, observationId } = await publicSetup();

    await sendAs(ownerId, "patch", `/gardens/${gardenId}`, { isPublic: false });

    expect((await listAs(stranger, tomato.id)).body).toEqual(PLANTING_NOT_FOUND);
    expect((await viewAs(stranger, observationId)).body).toEqual(OBSERVATION_NOT_FOUND);
    const res = await recordAs(stranger, tomato.id);
    expect(res.status).toBe(404);
    expect(res.body).toEqual(PLANTING_NOT_FOUND);
  });
});

describe("observations in a standard organization", () => {
  it.each([["owner"], ["manager"], ["contributor"]] as const)(
    "lets its %s record one",
    async (person) => {
      const people = await standardSetup();

      const res = await recordAs(people[person], people.planting.id);

      expect(res.status).toBe(201);
      expect(res.body.recordedByUserId).toBe(people[person]);
    },
  );

  it("refuses its Viewer with 403, and an outsider with 404", async () => {
    const people = await standardSetup();

    const asViewer = await recordAs(people.viewer, people.planting.id);
    const asOutsider = await recordAs(people.outsider, people.planting.id);

    expect(asViewer.status).toBe(403);
    expect(asViewer.body).toEqual(NO_PERMISSION);
    expect(asOutsider.status).toBe(404);
    expect(asOutsider.body).toEqual(PLANTING_NOT_FOUND);
    expect(await observationsOf(people.planting.id)).toEqual([]);
  });
});

describe("observations when a garden's access is changed", () => {
  it("refuses Contributors with 403 on a garden where their role acts as Viewer", async () => {
    const people = await standardSetup();
    const contributorRole = await builtInRoleId("Contributor");
    await sendAs(
      people.owner,
      "put",
      `/gardens/${people.garden.id}/role-access/${contributorRole}`,
      {
        accessRoleId: await builtInRoleId("Viewer"),
      },
    );

    const res = await recordAs(people.contributor, people.planting.id);

    expect(res.status).toBe(403);
    expect(res.body).toEqual(NO_PERMISSION);
    expect((await listAs(people.contributor, people.planting.id)).status).toBe(200);
    expect(await observationsOf(people.planting.id)).toEqual([]);
  });

  it("hides the planting from Contributors on a garden where their role has no access", async () => {
    const people = await standardSetup();
    const recorded = await recordAs(people.owner, people.planting.id);
    const contributorRole = await builtInRoleId("Contributor");
    await sendAs(
      people.owner,
      "put",
      `/gardens/${people.garden.id}/role-access/${contributorRole}`,
      {
        accessRoleId: null,
      },
    );

    expect((await recordAs(people.contributor, people.planting.id)).body).toEqual(
      PLANTING_NOT_FOUND,
    );
    expect((await listAs(people.contributor, people.planting.id)).body).toEqual(PLANTING_NOT_FOUND);
    expect((await viewAs(people.contributor, recorded.body.id)).body).toEqual(
      OBSERVATION_NOT_FOUND,
    );
    expect(await observationsOf(people.planting.id)).toHaveLength(1);
  });

  it("refuses a Contributor with 403 once their own access to the garden is Viewer", async () => {
    const people = await standardSetup();
    await sendAs(
      people.owner,
      "put",
      `/gardens/${people.garden.id}/permissions/${people.contributorMembership.id}`,
      { roleId: await builtInRoleId("Viewer") },
    );

    const res = await recordAs(people.contributor, people.planting.id);

    expect(res.status).toBe(403);
    expect(res.body).toEqual(NO_PERMISSION);
  });

  it("lets a member's own access win over their role's, so one Contributor can still record", async () => {
    const people = await standardSetup();
    const contributorRole = await builtInRoleId("Contributor");
    await sendAs(
      people.owner,
      "put",
      `/gardens/${people.garden.id}/role-access/${contributorRole}`,
      {
        accessRoleId: null,
      },
    );
    await sendAs(
      people.owner,
      "put",
      `/gardens/${people.garden.id}/permissions/${people.contributorMembership.id}`,
      { roleId: contributorRole },
    );

    expect((await recordAs(people.contributor, people.planting.id)).status).toBe(201);
  });

  // Nobody can take Managers' access away through the API (no one outranks them), so the override is
  // written straight to the database to show the owner doesn't depend on their role.
  it("always lets the organization's owner record, whatever their role's access", async () => {
    const people = await standardSetup();
    await db.insert(gardenRoleOverride).values({
      gardenId: people.garden.id,
      resourceRoleId: await builtInRoleId("Manager"),
      accessRoleId: null,
    });

    expect((await recordAs(people.manager, people.planting.id)).status).toBe(404);
    expect((await recordAs(people.owner, people.planting.id)).status).toBe(201);
  });
});

describe("observations after someone is removed from the organization", () => {
  it("refuses them and hides what they recorded from them, but keeps it for everyone else", async () => {
    const people = await standardSetup();
    const recorded = await recordAs(people.contributor, people.planting.id);
    expect(recorded.status).toBe(201);

    await sendAs(
      people.owner,
      "delete",
      `/organization-members/${people.contributorMembership.id}`,
    );

    const res = await recordAs(people.contributor, people.planting.id);
    expect(res.status).toBe(404);
    expect(res.body).toEqual(PLANTING_NOT_FOUND);
    expect((await listAs(people.contributor, people.planting.id)).status).toBe(404);
    expect((await viewAs(people.contributor, recorded.body.id)).status).toBe(404);
    const kept = await viewAs(people.owner, recorded.body.id);
    expect(kept.status).toBe(200);
    expect(kept.body.recordedByUserId).toBe(people.contributor);
  });
});

async function changeAs(userId: string, observationId: string, body: object) {
  return request(app)
    .patch(`/api/v1/observations/${observationId}`)
    .set("Authorization", `Bearer ${await tokenFor(userId)}`)
    .send(body);
}

async function deleteAs(userId: string, observationId: string) {
  return request(app)
    .delete(`/api/v1/observations/${observationId}`)
    .set("Authorization", `Bearer ${await tokenFor(userId)}`);
}

describe("changing an observation", () => {
  it("changes only the fields sent, replaces the measurements, and keeps who recorded it", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const recorded = await recordAs(ownerId, tomato.id);

    const res = await changeAs(ownerId, recorded.body.id, {
      notes: "Fixed a typo",
      measurements: [{ metricName: "width", value: "4", unit: "cm" }],
    });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: recorded.body.id,
      observedAt: OBSERVED_AT,
      notes: "Fixed a typo",
      recordedByUserId: ownerId,
      measurements: [{ metricName: "width", value: "4", unit: "cm" }],
    });
    expect(await measurementsOf(recorded.body.id)).toHaveLength(1);
    expect(new Date(res.body.updatedAt).getTime()).toBeGreaterThan(
      new Date(recorded.body.updatedAt).getTime(),
    );
  });

  it("changes the time, within the same limits as recording", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const recorded = await recordAs(ownerId, tomato.id);

    const moved = await changeAs(ownerId, recorded.body.id, {
      observedAt: "2026-04-20T08:00:00.000Z",
    });
    const future = await changeAs(ownerId, recorded.body.id, {
      observedAt: "2999-01-01T00:00:00.000Z",
    });
    const early = await changeAs(ownerId, recorded.body.id, {
      observedAt: "2026-03-01T00:00:00.000Z",
    });

    expect(moved.status).toBe(200);
    expect(moved.body.observedAt).toBe("2026-04-20T08:00:00.000Z");
    expect(future.status).toBe(400);
    expect(early.status).toBe(400);
    expect(early.body.error).toContain("Can't be before the planting date");
  });

  it("refuses to leave an observation with nothing in it, and changes nothing", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const recorded = await recordAs(ownerId, tomato.id);

    const res = await changeAs(ownerId, recorded.body.id, { notes: null, measurements: [] });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("Add notes, a measurement, or a photo");
    expect(await measurementsOf(recorded.body.id)).toHaveLength(2);
    const [row] = await observationsOf(tomato.id);
    expect(row?.notes).toBe("Healthy growth");
  });

  it("lets an observation with a photo drop its notes and measurements", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const storedFileId = await uploadPhoto(ownerId, tomato.id);
    const recorded = await recordAs(ownerId, tomato.id, { ...VALID, photos: [{ storedFileId }] });

    const res = await changeAs(ownerId, recorded.body.id, { notes: null, measurements: [] });

    expect(res.status).toBe(200);
    expect(res.body.photos).toHaveLength(1);
  });

  it.each([["manager"], ["contributor"]] as const)(
    "lets the organization's %s change anyone's, since they can edit plantings",
    async (person) => {
      const people = await organizationSetup();
      const recorded = await recordAs(people.observer, people.planting.id);

      const res = await changeAs(people[person], recorded.body.id, { notes: "Checked" });

      expect(res.status).toBe(200);
      expect(res.body.recordedByUserId).toBe(people.observer);
    },
  );

  it("lets someone who can only add observations change their own, and no one else's", async () => {
    const people = await organizationSetup();
    const theirs = await recordAs(people.observer, people.planting.id);
    const others = await recordAs(people.manager, people.planting.id);

    const own = await changeAs(people.observer, theirs.body.id, { notes: "Mine" });
    const notOwn = await changeAs(people.observer, others.body.id, { notes: "Not mine" });

    expect(own.status).toBe(200);
    expect(notOwn.status).toBe(403);
  });

  it.each([
    ["viewer", 403],
    ["noAccess", 404],
    ["outsider", 404],
  ] as const)("refuses the organization's %s with %i", async (person, status) => {
    const people = await organizationSetup();
    const recorded = await recordAs(people.manager, people.planting.id);

    const res = await changeAs(people[person], recorded.body.id, { notes: "Nope" });

    expect(res.status).toBe(status);
  });

  it("is a 404 for an observation that doesn't exist", async () => {
    const { ownerId } = await personalSetup();

    const res = await changeAs(ownerId, MISSING_ID, { notes: "Nope" });

    expect(res.status).toBe(404);
  });
});

describe("deleting an observation", () => {
  it("removes it with its measurements, photos, and their files", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const storedFileId = await uploadPhoto(ownerId, tomato.id);
    const recorded = await recordAs(ownerId, tomato.id, { ...VALID, photos: [{ storedFileId }] });

    const res = await deleteAs(ownerId, recorded.body.id);

    expect(res.status).toBe(204);
    expect(await observationsOf(tomato.id)).toEqual([]);
    expect(await measurementsOf(recorded.body.id)).toEqual([]);
    expect(await photosOf(recorded.body.id)).toEqual([]);
    expect(await fileExists(storedFileId)).toBe(false);
  });

  it("follows the same rule as changing one", async () => {
    const people = await organizationSetup();
    const theirs = await recordAs(people.observer, people.planting.id);
    const others = await recordAs(people.manager, people.planting.id);

    expect((await deleteAs(people.viewer, theirs.body.id)).status).toBe(403);
    expect((await deleteAs(people.outsider, theirs.body.id)).status).toBe(404);
    expect((await deleteAs(people.observer, others.body.id)).status).toBe(403);
    expect((await deleteAs(people.observer, theirs.body.id)).status).toBe(204);
    expect((await deleteAs(people.contributor, others.body.id)).status).toBe(204);
  });
});
