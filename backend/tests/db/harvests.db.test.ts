import { createClient } from "@supabase/supabase-js";
import { and, eq, inArray, like, or } from "drizzle-orm";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import app from "../../src/app.js";
import { db } from "../../src/db/index.js";
import {
  capability,
  harvest,
  milestone,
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
import { createFixtures } from "./support/fixtures.js";

// D6HT-54 and D6HT-56: recording harvests on a planting (iter.md, Feature 5, User Story 1), with the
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
// Planting and harvest dates are calendar days stored at noon UTC, as the app sends them.
const PLANTED_AT = "2026-03-15T12:00:00.000Z";
const HARVESTED_AT = "2026-06-10T12:00:00.000Z";
const VALID = {
  harvestedAt: HARVESTED_AT,
  yieldQuantity: "3",
  yieldUnit: "lb",
  destination: "Cafeteria",
  notes: "First pick",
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
    .post(`/api/v1/plantings/${plantingId}/harvests`)
    .set("Authorization", `Bearer ${await tokenFor(userId)}`)
    .send(body);
}

async function listAs(userId: string, plantingId: string, query = "") {
  return request(app)
    .get(`/api/v1/plantings/${plantingId}/harvests${query}`)
    .set("Authorization", `Bearer ${await tokenFor(userId)}`);
}

async function viewAs(userId: string, harvestId: string) {
  return request(app)
    .get(`/api/v1/harvests/${harvestId}`)
    .set("Authorization", `Bearer ${await tokenFor(userId)}`);
}

async function changeAs(userId: string, harvestId: string, body: object) {
  return request(app)
    .patch(`/api/v1/harvests/${harvestId}`)
    .set("Authorization", `Bearer ${await tokenFor(userId)}`)
    .send(body);
}

async function deleteAs(userId: string, harvestId: string) {
  return request(app)
    .delete(`/api/v1/harvests/${harvestId}`)
    .set("Authorization", `Bearer ${await tokenFor(userId)}`);
}

async function harvestRow(harvestId: string) {
  const [row] = await db.select().from(harvest).where(eq(harvest.id, harvestId));
  return row;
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
  filename: "basket.png",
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

async function photosOf(harvestId: string) {
  return db.select().from(photo).where(eq(photo.harvestId, harvestId));
}

async function fileExists(storedFileId: string) {
  const [file] = await db.select().from(storedFile).where(eq(storedFile.id, storedFileId));
  if (!file) return false;
  const { data } = await supabaseAdmin.storage.from(PHOTO_BUCKET).exists(file.storageObjectKey);
  return data;
}

async function harvestsOf(plantingId: string) {
  return db.select().from(harvest).where(eq(harvest.plantingId, plantingId));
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
  // No built-in role records harvests without adding photos, so this one is made for the test.
  const harvester = await fixtures.user("Hal", "Vester");
  const harvesterMembership = await fixtures.member(organization.id, harvester, "Viewer");
  const [harvesterRole] = await db
    .insert(resourceRole)
    .values({ organizationId: organization.id, name: "Harvester" })
    .returning();
  if (!harvesterRole) throw new Error("Failed to create test role");
  const keys = await db
    .select({ id: capability.id })
    .from(capability)
    .where(inArray(capability.key, ["view", "add_harvest"]));
  await db
    .insert(roleCapability)
    .values(keys.map(({ id }) => ({ resourceRoleId: harvesterRole.id, capabilityId: id })));
  await setGardenPermission(db, organization.id, {
    organizationMembershipId: harvesterMembership.id,
    gardenId: garden.id,
    resourceRoleId: harvesterRole.id,
  });
  const bed = await addBed(manager, garden.id, { name: "Bed A" });
  const tomato = await addPlanting(bed.id, manager);
  return {
    manager,
    viewer,
    contributor,
    noAccess,
    removed,
    outsider,
    harvester,
    planting: tomato,
    organizationId: organization.id,
    gardenId: garden.id,
    harvesterMembershipId: harvesterMembership.id,
  };
}

describe("recording a harvest", () => {
  it("saves the harvest, recorded by the person signed in", async () => {
    const { ownerId, planting: tomato } = await personalSetup();

    const res = await recordAs(ownerId, tomato.id);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      plantingId: tomato.id,
      harvestedAt: HARVESTED_AT,
      yieldQuantity: "3",
      yieldUnit: "lb",
      destination: "Cafeteria",
      notes: "First pick",
      recordedByUserId: ownerId,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
      photos: [],
    });
    expect(await harvestsOf(tomato.id)).toHaveLength(1);
  });

  it("keeps decimal yields and custom units exactly as entered", async () => {
    const { ownerId, planting: tomato } = await personalSetup();

    const res = await recordAs(ownerId, tomato.id, {
      harvestedAt: HARVESTED_AT,
      yieldQuantity: "2.50",
      yieldUnit: "bunches",
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      yieldQuantity: "2.50",
      yieldUnit: "bunches",
      destination: null,
      notes: null,
    });
  });

  it("allows any number of harvests of the same planting", async () => {
    const { ownerId, planting: tomato } = await personalSetup();

    for (const [day, amount] of [
      ["2026-06-10", "3"],
      ["2026-06-18", "4"],
      ["2026-06-27", "2.5"],
    ]) {
      const res = await recordAs(ownerId, tomato.id, {
        harvestedAt: `${day}T12:00:00.000Z`,
        yieldQuantity: amount,
        yieldUnit: "lb",
      });
      expect(res.status).toBe(201);
    }

    expect(await harvestsOf(tomato.id)).toHaveLength(3);
  });

  it("allows a harvest on the planting day", async () => {
    const { ownerId, planting: tomato } = await personalSetup();

    const res = await recordAs(ownerId, tomato.id, { ...VALID, harvestedAt: PLANTED_AT });

    expect(res.status).toBe(201);
  });

  it("refuses a harvest from before the planting date, and saves nothing", async () => {
    const { ownerId, planting: tomato } = await personalSetup();

    const res = await recordAs(ownerId, tomato.id, {
      ...VALID,
      harvestedAt: "2026-03-14T12:00:00.000Z",
    });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: "Invalid harvest details: harvestedAt: Can't be before the planting date (2026-03-15)",
    });
    expect(await harvestsOf(tomato.id)).toEqual([]);
  });

  it("refuses a harvest in the future, and saves nothing", async () => {
    const { ownerId, planting: tomato } = await personalSetup();

    const res = await recordAs(ownerId, tomato.id, {
      ...VALID,
      harvestedAt: "2999-01-01T12:00:00.000Z",
    });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("harvestedAt: Can't be in the future");
    expect(await harvestsOf(tomato.id)).toEqual([]);
  });

  it("refuses invalid details with a message naming the field, and saves nothing", async () => {
    const { ownerId, planting: tomato } = await personalSetup();

    const res = await recordAs(ownerId, tomato.id, { ...VALID, yieldQuantity: "0" });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("Invalid harvest details");
    expect(res.body.error).toContain("yieldQuantity");
    expect(await harvestsOf(tomato.id)).toEqual([]);
  });

  it("can't be recorded under someone else's name", async () => {
    const { ownerId, planting: tomato } = await personalSetup();

    const res = await recordAs(ownerId, tomato.id, { ...VALID, recordedByUserId: MISSING_ID });

    expect(res.status).toBe(400);
    expect(await harvestsOf(tomato.id)).toEqual([]);
  });

  it("can be recorded on a finished planting", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    await db
      .update(planting)
      .set({ status: "completed", endedAt: new Date() })
      .where(eq(planting.id, tomato.id));

    const res = await recordAs(ownerId, tomato.id);

    expect(res.status).toBe(201);
  });

  it("doesn't finish the planting", async () => {
    const { ownerId, planting: tomato } = await personalSetup();

    await recordAs(ownerId, tomato.id);
    const [after] = await db.select().from(planting).where(eq(planting.id, tomato.id));

    expect(after).toMatchObject({ status: "active", endedAt: null });
  });

  it("refuses an id that isn't one, and a planting that doesn't exist", async () => {
    const { ownerId } = await personalSetup();

    expect((await recordAs(ownerId, "nope")).status).toBe(400);
    const missing = await recordAs(ownerId, MISSING_ID);
    expect(missing.status).toBe(404);
    expect(missing.body).toEqual({ error: "Planting not found." });
  });
});

describe("who can record a harvest", () => {
  it("lets a personal garden's owner, and hides the garden from anyone else", async () => {
    const { planting: tomato, ownerId } = await personalSetup();
    const stranger = await fixtures.user("Sue", "Stranger");

    expect((await recordAs(ownerId, tomato.id)).status).toBe(201);
    const res = await recordAs(stranger, tomato.id);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Planting not found." });
    expect(await harvestsOf(tomato.id)).toHaveLength(1);
  });

  it.each([["manager"], ["contributor"], ["harvester"]] as const)(
    "lets the organization's %s",
    async (person) => {
      const people = await organizationSetup();

      const res = await recordAs(people[person], people.planting.id);

      expect(res.status).toBe(201);
      expect(res.body.recordedByUserId).toBe(people[person]);
    },
  );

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
      if (status === 403) {
        expect(res.body).toEqual({
          error: "You do not have permission to record harvests for this planting.",
        });
      }
      expect(await harvestsOf(people.planting.id)).toEqual([]);
    },
  );

  it("follows a garden override that takes add_harvest away", async () => {
    const people = await organizationSetup();
    const viewerRole = await findBuiltInRole(db, "Viewer");
    if (!viewerRole) throw new Error("Built-in role Viewer is missing");
    const [membership] = await db.query.organizationMembership.findMany({
      where: (m, { eq: equals }) => equals(m.userId, people.contributor),
    });
    if (!membership) throw new Error("Contributor membership is missing");
    const [bed] = await db.query.gardenBed.findMany({
      where: (b, { eq: equals }) => equals(b.id, people.planting.gardenBedId),
    });
    if (!bed) throw new Error("Bed is missing");
    await setGardenPermission(db, membership.organizationId, {
      organizationMembershipId: membership.id,
      gardenId: bed.gardenId,
      resourceRoleId: viewerRole.id,
    });

    const res = await recordAs(people.contributor, people.planting.id);

    expect(res.status).toBe(403);
  });

  it("checks access before the date, so a hidden planting gives nothing away", async () => {
    const people = await organizationSetup();

    const res = await recordAs(people.outsider, people.planting.id, {
      ...VALID,
      harvestedAt: "2026-01-01T12:00:00.000Z",
    });

    expect(res.status).toBe(404);
  });
});

describe("listing a planting's harvests", () => {
  it("lists them most recently harvested first", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    for (const day of ["2026-06-18", "2026-06-10", "2026-06-27"]) {
      await recordAs(ownerId, tomato.id, { ...VALID, harvestedAt: `${day}T12:00:00.000Z` });
    }

    const res = await listAs(ownerId, tomato.id);

    expect(res.status).toBe(200);
    expect(res.body.items.map((h: { harvestedAt: string }) => h.harvestedAt)).toEqual([
      "2026-06-27T12:00:00.000Z",
      "2026-06-18T12:00:00.000Z",
      "2026-06-10T12:00:00.000Z",
    ]);
    expect(res.body.items[0].photos).toEqual([]);
    expect(res.body.nextCursor).toBeNull();
  });

  it("pages through them without repeating or skipping one", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    // Two on the same day, so the order also has to break a tie.
    for (const day of ["2026-06-10", "2026-06-10", "2026-06-18", "2026-06-27", "2026-07-02"]) {
      await recordAs(ownerId, tomato.id, { ...VALID, harvestedAt: `${day}T12:00:00.000Z` });
    }

    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const query: string = `?limit=2${cursor ? `&cursor=${cursor}` : ""}`;
      const res = await listAs(ownerId, tomato.id, query);
      expect(res.status).toBe(200);
      seen.push(...res.body.items.map((h: { id: string }) => h.id));
      cursor = res.body.nextCursor;
    } while (cursor);

    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
  });

  it("shows only the planting that was asked for", async () => {
    const { ownerId, bed, planting: tomato } = await personalSetup();
    const basil = await addPlanting(bed.id, ownerId);
    await recordAs(ownerId, tomato.id);
    await recordAs(ownerId, basil.id);

    const res = await listAs(ownerId, tomato.id);

    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].plantingId).toBe(tomato.id);
  });

  it("lets someone who can only view, and hides the planting from anyone without access", async () => {
    const people = await organizationSetup();
    await recordAs(people.manager, people.planting.id);

    expect((await listAs(people.viewer, people.planting.id)).body.items).toHaveLength(1);
    expect((await listAs(people.noAccess, people.planting.id)).status).toBe(404);
    expect((await listAs(people.outsider, people.planting.id)).status).toBe(404);
  });
});

describe("seeing one harvest", () => {
  it("returns it", async () => {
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

  it("tells someone without access the same as for a harvest that doesn't exist", async () => {
    const people = await organizationSetup();
    const created = await recordAs(people.manager, people.planting.id);

    const hidden = await viewAs(people.outsider, created.body.id);
    const missing = await viewAs(people.outsider, MISSING_ID);

    expect(hidden.status).toBe(404);
    expect(hidden.body).toEqual({ error: "Harvest not found." });
    expect(missing.body).toEqual(hidden.body);
  });

  it("refuses an id that isn't one", async () => {
    const { ownerId } = await personalSetup();

    expect((await viewAs(ownerId, "nope")).status).toBe(400);
  });
});

describe("photos on a harvest", () => {
  it("attaches uploaded photos, with links that open them", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const first = await uploadPhoto(ownerId, tomato.id);
    const second = await uploadPhoto(ownerId, tomato.id);

    const res = await recordAs(ownerId, tomato.id, {
      ...VALID,
      photos: [{ storedFileId: first, caption: "Full basket" }, { storedFileId: second }],
    });

    expect(res.status).toBe(201);
    expect(res.body.photos.map((p: { caption: string | null }) => p.caption)).toEqual([
      "Full basket",
      null,
    ]);
    expect(res.body.photos[0]).toMatchObject({
      mediaType: "image/png",
      uploadedByUserId: ownerId,
    });
    expect(res.body.photos[0]).not.toHaveProperty("storageObjectKey");
    const opened = await fetch(res.body.photos[0].url);
    expect(opened.ok).toBe(true);
    const rows = await photosOf(res.body.id);
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.plantingId).toBeNull();
      expect(row.growthObservationId).toBeNull();
    }
  });

  it("includes the photos when the harvest is listed or read", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const file = await uploadPhoto(ownerId, tomato.id);
    const created = await recordAs(ownerId, tomato.id, {
      ...VALID,
      photos: [{ storedFileId: file }],
    });

    const listed = await listAs(ownerId, tomato.id);
    const read = await viewAs(ownerId, created.body.id);

    expect(listed.body.items[0].photos[0].id).toBe(created.body.photos[0].id);
    expect(read.body.photos[0].id).toBe(created.body.photos[0].id);
    expect(read.body.photos[0].url).toEqual(expect.any(String));
  });

  it("keeps a harvest's photos out of the planting's own photos", async () => {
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
    expect(await harvestsOf(tomato.id)).toEqual([]);
  });

  it.each([
    [
      "the planting",
      (userId: string, plantingId: string, storedFileId: string) =>
        attachPhoto(userId, plantingId, { storedFileId }),
    ],
    [
      "an observation",
      (userId: string, plantingId: string, storedFileId: string) =>
        createObservation(userId, plantingId, {
          observedAt: "2026-04-14T09:30:00.000Z",
          measurements: [],
          photos: [{ storedFileId }],
        }),
    ],
  ])("refuses a photo already attached to %s, and saves nothing", async (_label, attach) => {
    const { ownerId, planting: tomato } = await personalSetup();
    const file = await uploadPhoto(ownerId, tomato.id);
    await attach(ownerId, tomato.id, file);

    const res = await recordAs(ownerId, tomato.id, { ...VALID, photos: [{ storedFileId: file }] });

    expect(res.status).toBe(409);
    expect(await harvestsOf(tomato.id)).toEqual([]);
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
    expect(await harvestsOf(people.planting.id)).toEqual([]);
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
    expect(await harvestsOf(tomato.id)).toEqual([]);
  });

  it("needs upload_photo as well as add_harvest to include photos", async () => {
    const people = await organizationSetup();
    const file = await uploadPhoto(people.manager, people.planting.id);

    const withPhoto = await recordAs(people.harvester, people.planting.id, {
      ...VALID,
      photos: [{ storedFileId: file }],
    });
    const withoutPhoto = await recordAs(people.harvester, people.planting.id);

    expect(withPhoto.status).toBe(403);
    expect(withPhoto.body).toEqual({
      error: "You do not have permission to add photos to this planting.",
    });
    expect(withoutPhoto.status).toBe(201);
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

  it("hides a harvest's photo from someone who can't see the garden", async () => {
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

  it("removes the harvests and their photos' files when the planting is deleted", async () => {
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
    expect(await harvestsOf(tomato.id)).toEqual([]);
    expect(await photosOf(created.body.id)).toEqual([]);
    expect(await fileExists(file)).toBe(false);
  });
});

describe("changing a harvest", () => {
  it("changes only the fields sent, and keeps who recorded it", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const created = await recordAs(ownerId, tomato.id);

    const res = await changeAs(ownerId, created.body.id, { yieldQuantity: "4.5", yieldUnit: "kg" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: created.body.id,
      harvestedAt: HARVESTED_AT,
      yieldQuantity: "4.5",
      yieldUnit: "kg",
      destination: "Cafeteria",
      notes: "First pick",
      recordedByUserId: ownerId,
      photos: [],
    });
    expect(new Date(res.body.updatedAt).getTime()).toBeGreaterThanOrEqual(
      new Date(created.body.updatedAt).getTime(),
    );
    expect(await harvestRow(created.body.id)).toMatchObject({ yieldQuantity: "4.5" });
  });

  it("changes the date, and clears the destination and notes", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const created = await recordAs(ownerId, tomato.id);

    const res = await changeAs(ownerId, created.body.id, {
      harvestedAt: "2026-06-12T12:00:00.000Z",
      destination: null,
      notes: "",
    });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      harvestedAt: "2026-06-12T12:00:00.000Z",
      destination: null,
      notes: null,
    });
  });

  it("refuses a date before the planting date, and changes nothing", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const created = await recordAs(ownerId, tomato.id);

    const res = await changeAs(ownerId, created.body.id, {
      harvestedAt: "2026-03-14T12:00:00.000Z",
      yieldQuantity: "9",
    });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("Can't be before the planting date (2026-03-15)");
    expect(await harvestRow(created.body.id)).toMatchObject({ yieldQuantity: "3" });
  });

  it("refuses invalid details and an empty change", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const created = await recordAs(ownerId, tomato.id);

    expect((await changeAs(ownerId, created.body.id, { yieldQuantity: "0" })).status).toBe(400);
    expect((await changeAs(ownerId, created.body.id, {})).status).toBe(400);
    expect(await harvestRow(created.body.id)).toMatchObject({ yieldQuantity: "3" });
  });

  it("keeps the harvest's photos, and answers with them", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const file = await uploadPhoto(ownerId, tomato.id);
    const created = await recordAs(ownerId, tomato.id, {
      ...VALID,
      photos: [{ storedFileId: file }],
    });

    const res = await changeAs(ownerId, created.body.id, { notes: "Fixed" });

    expect(res.body.photos).toHaveLength(1);
    expect(res.body.photos[0].id).toBe(created.body.photos[0].id);
  });

  it("changes only the harvest asked for", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const first = await recordAs(ownerId, tomato.id);
    const second = await recordAs(ownerId, tomato.id);

    await changeAs(ownerId, first.body.id, { yieldQuantity: "8" });

    expect(await harvestRow(second.body.id)).toMatchObject({ yieldQuantity: "3" });
  });

  it("refuses an id that isn't one, and a harvest that doesn't exist", async () => {
    const { ownerId } = await personalSetup();

    expect((await changeAs(ownerId, "nope", { notes: "x" })).status).toBe(400);
    const missing = await changeAs(ownerId, MISSING_ID, { notes: "x" });
    expect(missing.status).toBe(404);
    expect(missing.body).toEqual({ error: "Harvest not found." });
  });
});

describe("who can change or delete a harvest", () => {
  it.each([
    ["changes", (userId: string, id: string) => changeAs(userId, id, { notes: "Fixed" }), 200],
    ["deletes", (userId: string, id: string) => deleteAs(userId, id), 204],
  ] as const)("anyone with edit_planting %s anyone's harvest", async (_label, act, status) => {
    const people = await organizationSetup();
    const byHarvester = await recordAs(people.harvester, people.planting.id);
    const byManager = await recordAs(people.manager, people.planting.id);

    expect((await act(people.manager, byHarvester.body.id)).status).toBe(status);
    expect((await act(people.contributor, byManager.body.id)).status).toBe(status);
  });

  it.each([
    ["change", (userId: string, id: string) => changeAs(userId, id, { notes: "Fixed" }), 200],
    ["delete", (userId: string, id: string) => deleteAs(userId, id), 204],
  ] as const)(
    "lets someone without edit_planting %s only the harvests they recorded",
    async (_label, act, status) => {
      const people = await organizationSetup();
      const own = await recordAs(people.harvester, people.planting.id);
      const managers = await recordAs(people.manager, people.planting.id);

      const other = await act(people.harvester, managers.body.id);
      expect(other.status).toBe(403);
      expect((await act(people.harvester, own.body.id)).status).toBe(status);
      expect(await harvestRow(managers.body.id)).toMatchObject({ notes: "First pick" });
    },
  );

  it("stops someone fixing their own harvests once they can't record harvests", async () => {
    const people = await organizationSetup();
    const own = await recordAs(people.harvester, people.planting.id);
    const viewerRole = await findBuiltInRole(db, "Viewer");
    if (!viewerRole) throw new Error("Built-in role Viewer is missing");
    await setGardenPermission(db, people.organizationId, {
      organizationMembershipId: people.harvesterMembershipId,
      gardenId: people.gardenId,
      resourceRoleId: viewerRole.id,
    });

    const changed = await changeAs(people.harvester, own.body.id, { notes: "Fixed" });
    const deleted = await deleteAs(people.harvester, own.body.id);

    expect(changed.status).toBe(403);
    expect(changed.body).toEqual({ error: "You do not have permission to change this harvest." });
    expect(deleted.status).toBe(403);
    expect(deleted.body).toEqual({ error: "You do not have permission to delete this harvest." });
    expect(await harvestRow(own.body.id)).toBeDefined();
  });

  it.each([
    ["viewer", 403],
    ["noAccess", 404],
    ["removed", 404],
    ["outsider", 404],
  ] as const)("refuses the organization's %s with %i", async (person, status) => {
    const people = await organizationSetup();
    const created = await recordAs(people.manager, people.planting.id);

    const changed = await changeAs(people[person], created.body.id, { notes: "Fixed" });
    const deleted = await deleteAs(people[person], created.body.id);

    expect(changed.status).toBe(status);
    expect(deleted.status).toBe(status);
    if (status === 404) expect(deleted.body).toEqual({ error: "Harvest not found." });
    expect(await harvestRow(created.body.id)).toMatchObject({ notes: "First pick" });
  });

  it("hides a personal garden's harvest from anyone but its owner", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const stranger = await fixtures.user("Sue", "Stranger");
    const created = await recordAs(ownerId, tomato.id);

    expect((await changeAs(stranger, created.body.id, { notes: "x" })).status).toBe(404);
    expect((await deleteAs(stranger, created.body.id)).status).toBe(404);
  });
});

describe("deleting a harvest", () => {
  it("deletes it, its photos, and their files, and nothing else", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const file = await uploadPhoto(ownerId, tomato.id);
    const doomed = await recordAs(ownerId, tomato.id, {
      ...VALID,
      photos: [{ storedFileId: file }],
    });
    const kept = await recordAs(ownerId, tomato.id);

    const res = await deleteAs(ownerId, doomed.body.id);

    expect(res.status).toBe(204);
    expect(await harvestRow(doomed.body.id)).toBeUndefined();
    expect(await photosOf(doomed.body.id)).toEqual([]);
    expect(await db.select().from(storedFile).where(eq(storedFile.id, file))).toEqual([]);
    expect(await fileExists(file)).toBe(false);
    expect(await harvestRow(kept.body.id)).toBeDefined();
    const [stillThere] = await db.select().from(planting).where(eq(planting.id, tomato.id));
    expect(stillThere).toBeDefined();
  });

  it("is gone afterwards: reading or deleting it again says it doesn't exist", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const created = await recordAs(ownerId, tomato.id);
    await deleteAs(ownerId, created.body.id);

    expect((await viewAs(ownerId, created.body.id)).status).toBe(404);
    expect((await deleteAs(ownerId, created.body.id)).status).toBe(404);
    expect((await listAs(ownerId, tomato.id)).body.items).toEqual([]);
  });

  it("refuses an id that isn't one", async () => {
    const { ownerId } = await personalSetup();

    expect((await deleteAs(ownerId, "nope")).status).toBe(400);
  });
});

// The harvest stages follow the planting's harvests (docs/data-model.md, Milestone): the earliest
// harvest dates first_harvest, and the second dates continued_harvest where that stage applies.
describe("growth stages from harvests", () => {
  async function stageOf(plantingId: string, stage: (typeof milestone.$inferSelect)["stage"]) {
    const [row] = await db
      .select()
      .from(milestone)
      .where(and(eq(milestone.plantingId, plantingId), eq(milestone.stage, stage)));
    return row;
  }

  function on(day: string) {
    return { ...VALID, harvestedAt: `${day}T12:00:00.000Z` };
  }

  it("reaches first_harvest with the first harvest, dated by it and credited to its recorder", async () => {
    const people = await organizationSetup();

    await recordAs(people.contributor, people.planting.id, on("2026-06-10"));

    expect(await stageOf(people.planting.id, "first_harvest")).toMatchObject({
      reachedAt: new Date("2026-06-10T12:00:00.000Z"),
      recordedByUserId: people.contributor,
    });
    expect(await stageOf(people.planting.id, "continued_harvest")).toBeUndefined();
  });

  it("reaches continued_harvest with the second harvest", async () => {
    const { ownerId, planting: tomato } = await personalSetup();

    await recordAs(ownerId, tomato.id, on("2026-06-10"));
    await recordAs(ownerId, tomato.id, on("2026-06-18"));
    await recordAs(ownerId, tomato.id, on("2026-06-27"));

    expect((await stageOf(tomato.id, "first_harvest"))?.reachedAt).toEqual(
      new Date("2026-06-10T12:00:00.000Z"),
    );
    expect((await stageOf(tomato.id, "continued_harvest"))?.reachedAt).toEqual(
      new Date("2026-06-18T12:00:00.000Z"),
    );
  });

  it("never reaches continued_harvest for a root crop, which is harvested once", async () => {
    const { ownerId, planting: carrots } = await personalSetup();
    await db.update(planting).set({ cropCategory: "root" }).where(eq(planting.id, carrots.id));

    await recordAs(ownerId, carrots.id, on("2026-06-10"));
    await recordAs(ownerId, carrots.id, on("2026-06-18"));

    expect(await stageOf(carrots.id, "first_harvest")).toBeDefined();
    expect(await stageOf(carrots.id, "continued_harvest")).toBeUndefined();
  });

  it("moves the stages when an earlier harvest is recorded later, keeping the milestones", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    await recordAs(ownerId, tomato.id, on("2026-06-18"));
    const firstBefore = await stageOf(tomato.id, "first_harvest");

    await recordAs(ownerId, tomato.id, on("2026-06-10"));

    const firstAfter = await stageOf(tomato.id, "first_harvest");
    expect(firstAfter?.id).toBe(firstBefore?.id);
    expect(firstAfter?.reachedAt).toEqual(new Date("2026-06-10T12:00:00.000Z"));
    expect((await stageOf(tomato.id, "continued_harvest"))?.reachedAt).toEqual(
      new Date("2026-06-18T12:00:00.000Z"),
    );
  });

  it("moves the stages when a harvest is re-dated", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const early = await recordAs(ownerId, tomato.id, on("2026-06-10"));
    await recordAs(ownerId, tomato.id, on("2026-06-18"));

    await changeAs(ownerId, early.body.id, { harvestedAt: "2026-06-25T12:00:00.000Z" });

    expect((await stageOf(tomato.id, "first_harvest"))?.reachedAt).toEqual(
      new Date("2026-06-18T12:00:00.000Z"),
    );
    expect((await stageOf(tomato.id, "continued_harvest"))?.reachedAt).toEqual(
      new Date("2026-06-25T12:00:00.000Z"),
    );
  });

  it("leaves the stages alone when a change doesn't touch the date", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const created = await recordAs(ownerId, tomato.id, on("2026-06-10"));
    const before = await stageOf(tomato.id, "first_harvest");

    await changeAs(ownerId, created.body.id, { yieldQuantity: "9" });

    expect(await stageOf(tomato.id, "first_harvest")).toEqual(before);
  });

  it("takes the stages away as harvests are deleted, until there are none", async () => {
    const people = await organizationSetup();
    const first = await recordAs(people.manager, people.planting.id, on("2026-06-10"));
    const second = await recordAs(people.contributor, people.planting.id, on("2026-06-18"));

    await deleteAs(people.manager, first.body.id);
    expect(await stageOf(people.planting.id, "first_harvest")).toMatchObject({
      reachedAt: new Date("2026-06-18T12:00:00.000Z"),
      recordedByUserId: people.contributor,
    });
    expect(await stageOf(people.planting.id, "continued_harvest")).toBeUndefined();

    await deleteAs(people.manager, second.body.id);
    expect(await stageOf(people.planting.id, "first_harvest")).toBeUndefined();
  });

  it("never refuses a harvest because of stage order", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const marked = await request(app)
      .post(`/api/v1/plantings/${tomato.id}/milestones`)
      .set("Authorization", `Bearer ${await tokenFor(ownerId)}`)
      .send({ stage: "fruiting", reachedAt: "2026-07-01T12:00:00.000Z" });
    expect(marked.status).toBe(201);

    const res = await recordAs(ownerId, tomato.id, on("2026-06-10"));

    expect(res.status).toBe(201);
    expect(await stageOf(tomato.id, "first_harvest")).toBeDefined();
  });

  it("shows the stage in the planting's milestones, to celebrate", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    await recordAs(ownerId, tomato.id, on("2026-06-10"));

    const res = await request(app)
      .get(`/api/v1/plantings/${tomato.id}/milestones`)
      .set("Authorization", `Bearer ${await tokenFor(ownerId)}`);

    const first = res.body.stages.find((s: { stage: string }) => s.stage === "first_harvest");
    expect(first.milestone).toMatchObject({ stage: "first_harvest", recordedByUserId: ownerId });
    expect(res.body.celebrate).toMatchObject({ stage: "first_harvest" });
  });

  async function changePlantingAs(userId: string, plantingId: string, body: object) {
    return request(app)
      .patch(`/api/v1/plantings/${plantingId}`)
      .set("Authorization", `Bearer ${await tokenFor(userId)}`)
      .send(body);
  }

  it("takes continued_harvest away when the crop becomes a root crop, instead of refusing", async () => {
    // A leafy green, so the stages its first harvest marks also apply to a root crop.
    const { ownerId, planting: greens } = await personalSetup();
    await db
      .update(planting)
      .set({ cropCategory: "leafy_green" })
      .where(eq(planting.id, greens.id));
    await recordAs(ownerId, greens.id, on("2026-06-10"));
    await recordAs(ownerId, greens.id, on("2026-06-18"));

    const res = await changePlantingAs(ownerId, greens.id, { cropCategory: "root" });

    expect(res.status).toBe(200);
    expect(await stageOf(greens.id, "first_harvest")).toBeDefined();
    expect(await stageOf(greens.id, "continued_harvest")).toBeUndefined();
  });

  it("reaches continued_harvest when a root crop with two harvests becomes another type", async () => {
    const { ownerId, planting: carrots } = await personalSetup();
    await db.update(planting).set({ cropCategory: "root" }).where(eq(planting.id, carrots.id));
    await recordAs(ownerId, carrots.id, on("2026-06-10"));
    const second = await recordAs(ownerId, carrots.id, on("2026-06-18"));
    expect(second.status).toBe(201);

    const res = await changePlantingAs(ownerId, carrots.id, { cropCategory: "leafy_green" });

    expect(res.status).toBe(200);
    expect(await stageOf(carrots.id, "continued_harvest")).toMatchObject({
      reachedAt: new Date("2026-06-18T12:00:00.000Z"),
      recordedByUserId: ownerId,
    });
  });

  it("still refuses a root crop when a stage marked by hand rules it out", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    await request(app)
      .post(`/api/v1/plantings/${tomato.id}/milestones`)
      .set("Authorization", `Bearer ${await tokenFor(ownerId)}`)
      .send({ stage: "flowering", reachedAt: "2026-05-01T12:00:00.000Z" });
    await recordAs(ownerId, tomato.id, on("2026-06-10"));
    await recordAs(ownerId, tomato.id, on("2026-06-18"));

    const res = await changePlantingAs(ownerId, tomato.id, { cropCategory: "root" });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe(
      // The first harvest marked fruiting, after flowering.
      "This planting has reached Flowering and Fruiting, which don't apply to root crops. Unmark them first.",
    );
    expect(await stageOf(tomato.id, "continued_harvest")).toBeDefined();
  });

  it("refuses a planting date after the first harvest, but allows the harvest's own day", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    await recordAs(ownerId, tomato.id, on("2026-06-10"));

    const late = await changePlantingAs(ownerId, tomato.id, {
      plantedAt: "2026-06-11T12:00:00.000Z",
    });
    expect(late.status).toBe(409);
    expect(late.body.error).toBe(
      "A harvest was recorded on 2026-06-10, before that planting date.",
    );

    const sameDay = await changePlantingAs(ownerId, tomato.id, {
      plantedAt: "2026-06-10T12:00:00.000Z",
    });
    expect(sameDay.status).toBe(200);
  });

  async function stagesOf(plantingId: string) {
    const rows = await db.select().from(milestone).where(eq(milestone.plantingId, plantingId));
    return rows.map((row) => row.stage).sort();
  }

  async function markAs(userId: string, plantingId: string, stage: string, day: string) {
    const res = await request(app)
      .post(`/api/v1/plantings/${plantingId}/milestones`)
      .set("Authorization", `Bearer ${await tokenFor(userId)}`)
      .send({ stage, reachedAt: `${day}T12:00:00.000Z` });
    expect(res.status).toBe(201);
    return res.body;
  }

  it("marks the stages leading up to the first harvest, dated by it and credited to its recorder", async () => {
    const people = await organizationSetup();

    await recordAs(people.contributor, people.planting.id, on("2026-06-10"));

    expect(await stagesOf(people.planting.id)).toEqual([
      "first_harvest",
      "flowering",
      "fruiting",
      "growing",
      "sprouted",
      "true_leaves",
    ]);
    expect(await stageOf(people.planting.id, "growing")).toMatchObject({
      reachedAt: new Date("2026-06-10T12:00:00.000Z"),
      recordedByUserId: people.contributor,
    });
  });

  it("marks only the stages after the last one reached, and only those that apply", async () => {
    const { ownerId, planting: lettuce } = await personalSetup();
    await db
      .update(planting)
      .set({ cropCategory: "leafy_green", plantingMethod: "transplant" })
      .where(eq(planting.id, lettuce.id));
    const leaves = await markAs(ownerId, lettuce.id, "true_leaves", "2026-04-02");

    await recordAs(ownerId, lettuce.id, on("2026-06-10"));

    expect(await stagesOf(lettuce.id)).toEqual(["first_harvest", "growing", "true_leaves"]);
    expect(await stageOf(lettuce.id, "true_leaves")).toMatchObject({
      id: leaves.id,
      reachedAt: new Date("2026-04-02T12:00:00.000Z"),
    });
  });

  it("celebrates only the first harvest, not the stages marked with it", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const viewer = await request(app)
      .post(`/api/v1/plantings/${tomato.id}/milestone-views`)
      .set("Authorization", `Bearer ${await tokenFor(ownerId)}`);
    expect(viewer.status).toBe(204);

    await recordAs(ownerId, tomato.id, on("2026-06-10"));
    const res = await request(app)
      .get(`/api/v1/plantings/${tomato.id}/milestones`)
      .set("Authorization", `Bearer ${await tokenFor(ownerId)}`);

    expect(res.body.celebrate).toMatchObject({ stage: "first_harvest" });
  });

  it("dates them by the last stage reached instead, when the harvest is dated before it", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    await markAs(ownerId, tomato.id, "growing", "2026-06-15");

    await recordAs(ownerId, tomato.id, on("2026-06-10"));

    for (const stage of ["flowering", "fruiting"] as const) {
      expect(await stageOf(tomato.id, stage)).toMatchObject({
        reachedAt: new Date("2026-06-15T12:00:00.000Z"),
      });
    }
    expect(await stageOf(tomato.id, "first_harvest")).toMatchObject({
      reachedAt: new Date("2026-06-10T12:00:00.000Z"),
    });
  });

  it("leaves the stages marked with the first harvest when it's deleted", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const first = await recordAs(ownerId, tomato.id, on("2026-06-10"));

    await deleteAs(ownerId, first.body.id);

    expect(await stagesOf(tomato.id)).toEqual([
      "flowering",
      "fruiting",
      "growing",
      "sprouted",
      "true_leaves",
    ]);
  });

  async function unmarkAs(userId: string, milestoneId: string) {
    return request(app)
      .delete(`/api/v1/milestones/${milestoneId}`)
      .set("Authorization", `Bearer ${await tokenFor(userId)}`);
  }

  it("keeps the stages marked by hand while the planting has harvests", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    await recordAs(ownerId, tomato.id, on("2026-06-10"));
    const fruiting = await stageOf(tomato.id, "fruiting");

    const res = await unmarkAs(ownerId, fruiting!.id);

    expect(res.status).toBe(409);
    expect(res.body.error).toBe(
      "Fruiting can't be unmarked once the planting has been harvested. Delete its harvests first.",
    );
    expect(await stageOf(tomato.id, "fruiting")).toBeDefined();
  });

  it("lets them be unmarked again once its harvests are deleted", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const harvested = await recordAs(ownerId, tomato.id, on("2026-06-10"));
    await deleteAs(ownerId, harvested.body.id);
    const fruiting = await stageOf(tomato.id, "fruiting");

    expect((await unmarkAs(ownerId, fruiting!.id)).status).toBe(204);
    expect(await stageOf(tomato.id, "fruiting")).toBeUndefined();
  });

  it("marks the stages a new crop type brings in, without celebrating them", async () => {
    const { ownerId, planting: greens } = await personalSetup();
    await db
      .update(planting)
      .set({ cropCategory: "leafy_green" })
      .where(eq(planting.id, greens.id));
    await recordAs(ownerId, greens.id, on("2026-06-10"));
    const seen = await request(app)
      .post(`/api/v1/plantings/${greens.id}/milestone-views`)
      .set("Authorization", `Bearer ${await tokenFor(ownerId)}`);
    expect(seen.status).toBe(204);

    // Flowering and fruiting now apply, between growing and the first harvest, both on its day.
    const res = await changePlantingAs(ownerId, greens.id, { cropCategory: "fruiting" });

    expect(res.status).toBe(200);
    for (const stage of ["flowering", "fruiting"] as const) {
      expect(await stageOf(greens.id, stage)).toMatchObject({
        reachedAt: new Date("2026-06-10T12:00:00.000Z"),
        recordedByUserId: ownerId,
      });
    }
    const listed = await request(app)
      .get(`/api/v1/plantings/${greens.id}/milestones`)
      .set("Authorization", `Bearer ${await tokenFor(ownerId)}`);
    expect(listed.body.celebrate).toBeNull();
  });

  it("doesn't mark stages a new crop type brings in before the planting is harvested", async () => {
    const { ownerId, planting: greens } = await personalSetup();
    await db
      .update(planting)
      .set({ cropCategory: "leafy_green" })
      .where(eq(planting.id, greens.id));

    await changePlantingAs(ownerId, greens.id, { cropCategory: "fruiting" });

    expect(await stagesOf(greens.id)).toEqual([]);
  });

  it("saves nothing, stage included, when the harvest is refused", async () => {
    const { ownerId, planting: tomato } = await personalSetup();
    const file = await uploadPhoto(ownerId, tomato.id, { send: false });

    const res = await recordAs(ownerId, tomato.id, { ...VALID, photos: [{ storedFileId: file }] });

    expect(res.status).toBe(409);
    expect(await stageOf(tomato.id, "first_harvest")).toBeUndefined();
  });
});
