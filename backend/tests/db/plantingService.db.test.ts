import { eq, inArray, like, or } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "../../src/db/index.js";
import { photo, planting, storedFile } from "../../src/db/schema/index.js";
import { PHOTO_BUCKET } from "../../src/lib/photoStorage.js";
import { supabaseAdmin } from "../../src/lib/supabase.js";
import { setGardenPermission } from "../../src/repositories/gardenPermissionRepository.js";
import { findBuiltInRole } from "../../src/repositories/resourceRoleRepository.js";
import { createGardenBed } from "../../src/services/gardenBedService.js";
import { createGarden } from "../../src/services/gardenService.js";
import { attachPhoto, startPhotoUpload } from "../../src/services/photoService.js";
import {
  createPlanting,
  deletePlanting,
  getPlanting,
  listPlantings,
  listUnits,
  updatePlanting,
} from "../../src/services/plantingService.js";
import { errorMessage, errorStatus } from "./support/errors.js";
import { createFixtures } from "./support/fixtures.js";

const fixtures = createFixtures();
const plantingIds: string[] = [];

const MISSING_ID = "00000000-0000-4000-8000-000000000000";
const PAGE = { limit: 20 };
const IMAGE = Buffer.from("not really an image, but Storage only checks the declared type");
const PNG_DETAILS = {
  filename: "tomato.png",
  mediaType: "image/png" as const,
  byteSize: IMAGE.length,
};
const TOMATO = {
  cropName: "Tomato",
  plantedAt: "2026-03-15T12:00:00.000Z",
  initialQuantity: "6",
  initialQuantityUnit: "plants",
};

// Stored files outlive the gardens fixtures removes, and would stop their users being deleted.
afterEach(async () => {
  vi.restoreAllMocks();
  const ids = plantingIds.splice(0);
  if (ids.length > 0) {
    const folders = ids.map((id) => like(storedFile.storageObjectKey, `plantings/${id}/%`));
    const files = await db
      .select()
      .from(storedFile)
      .where(or(...folders));
    await db.delete(photo).where(inArray(photo.plantingId, ids));
    if (files.length > 0) {
      await db.delete(storedFile).where(
        inArray(
          storedFile.id,
          files.map((file) => file.id),
        ),
      );
      await supabaseAdmin.storage
        .from(PHOTO_BUCKET)
        .remove(files.map((file) => file.storageObjectKey));
    }
  }
  await fixtures.cleanup();
});

async function roleId(name: string) {
  const role = await findBuiltInRole(db, name);
  if (!role) throw new Error(`Built-in role ${name} is missing`);
  return role.id;
}

async function plant(
  userId: string,
  bedId: string,
  overrides: Partial<typeof TOMATO> & { variety?: string; notes?: string } = {},
) {
  const created = await createPlanting(userId, bedId, { ...TOMATO, ...overrides });
  plantingIds.push(created.id);
  return created;
}

async function personalSetup() {
  const ownerId = await fixtures.user("Maya", "Lopez");
  const garden = await createGarden(ownerId, { name: "Back yard" });
  fixtures.trackGarden(garden.id);
  const bed = await createGardenBed(ownerId, garden.id, { name: "Bed A" });
  return { ownerId, garden, bed };
}

// An educational organization with one person in each of these roles, and a Contributor override
// on its garden for a Member.
async function organizationSetup() {
  const managerId = await fixtures.user("Maya", "Lopez");
  const { organization } = await fixtures.organizationWithManager(managerId, {
    organizationType: "educational",
  });
  const member = await fixtures.user("Sam", "Chen");
  const student = await fixtures.user("Stu", "Dent");
  const outsider = await fixtures.user("Sue", "Stranger");
  const contributor = await fixtures.user("Priya", "Nair");
  await fixtures.member(organization.id, member, "Member");
  await fixtures.member(organization.id, student, "Student");
  const contributorMembership = await fixtures.member(organization.id, contributor, "Member");
  const garden = await fixtures.organizationGarden(organization.id, managerId);
  await setGardenPermission(db, organization.id, {
    organizationMembershipId: contributorMembership.id,
    gardenId: garden.id,
    resourceRoleId: await roleId("Contributor"),
  });
  const bed = await createGardenBed(managerId, garden.id, { name: "Bed A" });
  return {
    organizationId: organization.id,
    managerId,
    member,
    student,
    outsider,
    contributor,
    contributorMembershipId: contributorMembership.id,
    garden,
    bed,
  };
}

async function addPhoto(userId: string, plantingId: string) {
  const { storedFileId, uploadUrl } = await startPhotoUpload(userId, plantingId, PNG_DETAILS);
  await sendFile(uploadUrl);
  return attachPhoto(userId, plantingId, { storedFileId });
}

async function sendFile(uploadUrl: string) {
  const res = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "image/png" },
    body: new Uint8Array(IMAGE),
  });
  if (!res.ok) throw new Error(`Upload failed: ${res.status} ${await res.text()}`);
}

async function objectKeyOf(storedFileId: string) {
  const [file] = await db.select().from(storedFile).where(eq(storedFile.id, storedFileId));
  if (!file) throw new Error("Stored file is missing");
  return file.storageObjectKey;
}

async function fileExists(objectKey: string) {
  const { data } = await supabaseAdmin.storage.from(PHOTO_BUCKET).exists(objectKey);
  return data;
}

describe("createPlanting", () => {
  it("adds a planting to a personal garden's bed, recording who added it", async () => {
    const { ownerId, bed } = await personalSetup();

    const created = await plant(ownerId, bed.id, { variety: "Roma", notes: "Sunny corner" });

    expect(created).toMatchObject({
      gardenBedId: bed.id,
      cropName: "Tomato",
      variety: "Roma",
      initialQuantity: "6",
      initialQuantityUnit: "plants",
      notes: "Sunny corner",
      status: "active",
      endedAt: null,
      createdByUserId: ownerId,
    });
    expect(created.plantedAt.toISOString()).toBe("2026-03-15T12:00:00.000Z");
    expect(created.capabilities).toContain("edit_planting");
  });

  it("keeps a decimal quantity exactly", async () => {
    const { ownerId, bed } = await personalSetup();

    const created = await plant(ownerId, bed.id, { initialQuantity: "2.5" });

    expect(created.initialQuantity).toBe("2.5");
  });

  it("lets a manager add one to an organization garden", async () => {
    const { managerId, bed } = await organizationSetup();

    const created = await plant(managerId, bed.id);

    expect(created.createdByUserId).toBe(managerId);
  });

  it("refuses people who can see the bed but can't add plantings", async () => {
    const { member, contributor, bed } = await organizationSetup();

    expect(await errorStatus(createPlanting(member, bed.id, TOMATO))).toBe(403);
    expect(await errorStatus(createPlanting(contributor, bed.id, TOMATO))).toBe(403);
  });

  it("tells people who can't see the bed that it doesn't exist", async () => {
    const { student, outsider, bed } = await organizationSetup();
    const personal = await personalSetup();

    for (const attempt of [
      () => createPlanting(student, bed.id, TOMATO),
      () => createPlanting(outsider, bed.id, TOMATO),
      () => createPlanting(outsider, personal.bed.id, TOMATO),
      () => createPlanting(outsider, MISSING_ID, TOMATO),
    ]) {
      expect(await errorStatus(attempt())).toBe(404);
    }
    expect(await errorMessage(createPlanting(outsider, bed.id, TOMATO))).toBe(
      await errorMessage(createPlanting(outsider, MISSING_ID, TOMATO)),
    );
  });

  // The route refuses this first; the database's check constraint backs it up.
  it("can't store a quantity that isn't above zero", async () => {
    const { ownerId, bed } = await personalSetup();

    const status = await errorStatus(
      createPlanting(ownerId, bed.id, { ...TOMATO, initialQuantity: "0" }),
    );

    expect(status).toBe(500);
  });
});

describe("listPlantings", () => {
  it("lists a bed's plantings, newest first, in pages", async () => {
    const { ownerId, bed } = await personalSetup();
    const first = await plant(ownerId, bed.id, { cropName: "Basil" });
    const second = await plant(ownerId, bed.id, { cropName: "Tomato" });
    const third = await plant(ownerId, bed.id, { cropName: "Pepper" });

    const page1 = await listPlantings(ownerId, bed.id, { limit: 2 });
    const page2 = await listPlantings(ownerId, bed.id, {
      limit: 2,
      after: page1.next ?? undefined,
    });

    expect(page1.items.map((item) => item.id)).toEqual([third.id, second.id]);
    expect(page2.items.map((item) => item.id)).toEqual([first.id]);
    expect(page2.next).toBeNull();
  });

  it("only lists the bed asked about", async () => {
    const { ownerId, garden, bed } = await personalSetup();
    const other = await createGardenBed(ownerId, garden.id, { name: "Bed B" });
    await plant(ownerId, other.id);

    expect((await listPlantings(ownerId, bed.id, PAGE)).items).toEqual([]);
  });

  it("lets anyone who can view the garden see them, and hides them from everyone else", async () => {
    const { managerId, member, contributor, student, outsider, bed } = await organizationSetup();
    const created = await plant(managerId, bed.id);

    for (const viewer of [managerId, member, contributor]) {
      expect((await listPlantings(viewer, bed.id, PAGE)).items.map((item) => item.id)).toEqual([
        created.id,
      ]);
    }
    expect(await errorStatus(listPlantings(student, bed.id, PAGE))).toBe(404);
    expect(await errorStatus(listPlantings(outsider, bed.id, PAGE))).toBe(404);
  });
});

describe("getPlanting", () => {
  it("returns the planting with what the caller may do", async () => {
    const { managerId, member, bed } = await organizationSetup();
    const created = await plant(managerId, bed.id);

    const seen = await getPlanting(member, created.id);

    expect(seen.id).toBe(created.id);
    expect(seen.capabilities).toEqual(["view"]);
  });

  it("gives a Contributor override its capabilities", async () => {
    const { managerId, contributor, bed } = await organizationSetup();
    const created = await plant(managerId, bed.id);

    const seen = await getPlanting(contributor, created.id);

    expect(seen.capabilities).toEqual(
      expect.arrayContaining(["view", "add_observation", "add_harvest", "upload_photo"]),
    );
    expect(seen.capabilities).not.toContain("edit_planting");
  });

  it("says 404 the same way for a planting the caller can't see and one that doesn't exist", async () => {
    const { managerId, student, outsider, bed } = await organizationSetup();
    const created = await plant(managerId, bed.id);

    expect(await errorStatus(getPlanting(student, created.id))).toBe(404);
    expect(await errorStatus(getPlanting(outsider, created.id))).toBe(404);
    expect(await errorMessage(getPlanting(outsider, created.id))).toBe(
      await errorMessage(getPlanting(outsider, MISSING_ID)),
    );
  });

  it("never shows a planting in someone else's personal garden", async () => {
    const { ownerId, bed } = await personalSetup();
    const created = await plant(ownerId, bed.id);
    const stranger = await fixtures.user("Sue", "Stranger");

    expect(await errorStatus(getPlanting(stranger, created.id))).toBe(404);
  });
});

describe("updatePlanting", () => {
  it("changes only what it is given", async () => {
    const { ownerId, bed } = await personalSetup();
    const created = await plant(ownerId, bed.id, { variety: "Roma" });

    const updated = await updatePlanting(ownerId, created.id, {
      cropName: "Basil",
      plantedAt: "2026-04-01T12:00:00.000Z",
      initialQuantity: "12.5",
    });

    expect(updated).toMatchObject({
      cropName: "Basil",
      variety: "Roma",
      initialQuantity: "12.5",
      initialQuantityUnit: "plants",
    });
    expect(updated.plantedAt.toISOString()).toBe("2026-04-01T12:00:00.000Z");
    expect(updated.capabilities).toContain("edit_planting");
  });

  it("clears variety and notes with null", async () => {
    const { ownerId, bed } = await personalSetup();
    const created = await plant(ownerId, bed.id, { variety: "Roma", notes: "Shade" });

    const updated = await updatePlanting(ownerId, created.id, { variety: null, notes: null });

    expect(updated.variety).toBeNull();
    expect(updated.notes).toBeNull();
  });

  it("lets a manager edit, and refuses people who can only view or contribute", async () => {
    const { managerId, member, contributor, bed } = await organizationSetup();
    const created = await plant(managerId, bed.id);

    expect((await updatePlanting(managerId, created.id, { cropName: "Basil" })).cropName).toBe(
      "Basil",
    );
    expect(await errorStatus(updatePlanting(member, created.id, { cropName: "Kale" }))).toBe(403);
    expect(await errorStatus(updatePlanting(contributor, created.id, { cropName: "Kale" }))).toBe(
      403,
    );
  });

  it("says 404 to people who can't see the planting, and leaves it alone", async () => {
    const { managerId, student, outsider, bed } = await organizationSetup();
    const created = await plant(managerId, bed.id);

    expect(await errorStatus(updatePlanting(student, created.id, { cropName: "Kale" }))).toBe(404);
    expect(await errorStatus(updatePlanting(outsider, created.id, { cropName: "Kale" }))).toBe(404);
    expect(await errorStatus(updatePlanting(managerId, MISSING_ID, { cropName: "Kale" }))).toBe(
      404,
    );
    expect((await getPlanting(managerId, created.id)).cropName).toBe("Tomato");
  });
});

describe("deletePlanting", () => {
  it("deletes the planting and nothing else in the bed", async () => {
    const { ownerId, bed } = await personalSetup();
    const doomed = await plant(ownerId, bed.id);
    const kept = await plant(ownerId, bed.id, { cropName: "Basil" });

    await deletePlanting(ownerId, doomed.id);

    expect((await listPlantings(ownerId, bed.id, PAGE)).items.map((item) => item.id)).toEqual([
      kept.id,
    ]);
  });

  it("removes its photos and their files, attached or pending, but not other plantings' files", async () => {
    const { ownerId, bed } = await personalSetup();
    const doomed = await plant(ownerId, bed.id);
    const kept = await plant(ownerId, bed.id, { cropName: "Basil" });
    const attached = await addPhoto(ownerId, doomed.id);
    const pending = await startPhotoUpload(ownerId, doomed.id, PNG_DETAILS);
    await sendFile(pending.uploadUrl);
    const keptPhoto = await addPhoto(ownerId, kept.id);
    const attachedKey = await objectKeyOf(attached.storedFileId);
    const pendingKey = await objectKeyOf(pending.storedFileId);
    const keptKey = await objectKeyOf(keptPhoto.storedFileId);

    await deletePlanting(ownerId, doomed.id);

    expect(await fileExists(attachedKey)).toBe(false);
    expect(await fileExists(pendingKey)).toBe(false);
    expect(await fileExists(keptKey)).toBe(true);
    expect(await db.select().from(photo).where(eq(photo.plantingId, doomed.id))).toEqual([]);
    expect(
      await db
        .select()
        .from(storedFile)
        .where(inArray(storedFile.id, [attached.storedFileId, pending.storedFileId])),
    ).toEqual([]);
  });

  it("keeps the planting if Storage can't remove its files", async () => {
    const { ownerId, bed } = await personalSetup();
    const created = await plant(ownerId, bed.id);
    await addPhoto(ownerId, created.id);
    const fileApi = Object.getPrototypeOf(supabaseAdmin.storage.from(PHOTO_BUCKET));
    vi.spyOn(fileApi, "remove").mockResolvedValueOnce({ data: null, error: new Error("down") });

    expect(await errorStatus(deletePlanting(ownerId, created.id))).toBe(500);
    expect(
      await db.select({ id: planting.id }).from(planting).where(eq(planting.id, created.id)),
    ).toHaveLength(1);
  });

  it("lets a manager delete, refuses viewers and contributors, and hides it from others", async () => {
    const { managerId, member, contributor, student, outsider, bed } = await organizationSetup();
    const created = await plant(managerId, bed.id);

    expect(await errorStatus(deletePlanting(member, created.id))).toBe(403);
    expect(await errorStatus(deletePlanting(contributor, created.id))).toBe(403);
    expect(await errorStatus(deletePlanting(student, created.id))).toBe(404);
    expect(await errorStatus(deletePlanting(outsider, created.id))).toBe(404);
    await deletePlanting(managerId, created.id);
    expect(await errorStatus(deletePlanting(managerId, created.id))).toBe(404);
  });
});

describe("listUnits", () => {
  it("counts the units used in this garden, most used first, merging case and spaces", async () => {
    const { ownerId, bed } = await personalSetup();
    await plant(ownerId, bed.id, { initialQuantityUnit: "flats" });
    await plant(ownerId, bed.id, { initialQuantityUnit: "Flats" });
    await plant(ownerId, bed.id, { initialQuantityUnit: "flats" });
    await plant(ownerId, bed.id, { initialQuantityUnit: "seeds" });
    await plant(ownerId, bed.id, { initialQuantityUnit: "cloves" });

    const units = await listUnits(ownerId, bed.id);

    expect(units.thisGarden).toEqual([
      { unit: "flats", count: 3 },
      { unit: "cloves", count: 1 },
      { unit: "seeds", count: 1 },
    ]);
    expect(units.elsewhere).toEqual([]);
  });

  it("lists the owner's other gardens' units separately, leaving out ones used here", async () => {
    const { ownerId, bed } = await personalSetup();
    const otherGarden = await createGarden(ownerId, { name: "Allotment" });
    fixtures.trackGarden(otherGarden.id);
    const otherBed = await createGardenBed(ownerId, otherGarden.id, { name: "Plot 1" });
    await plant(ownerId, bed.id, { initialQuantityUnit: "seeds" });
    await plant(ownerId, otherBed.id, { initialQuantityUnit: "Seeds" });
    await plant(ownerId, otherBed.id, { initialQuantityUnit: "slips" });

    const units = await listUnits(ownerId, bed.id);

    expect(units.thisGarden).toEqual([{ unit: "seeds", count: 1 }]);
    expect(units.elsewhere).toEqual([{ unit: "slips", count: 1 }]);
  });

  it("includes the organization's other gardens the caller can see, and none they can't", async () => {
    const { organizationId, managerId, contributor, contributorMembershipId, bed } =
      await organizationSetup();
    const visible = await fixtures.organizationGarden(organizationId, managerId);
    const hidden = await fixtures.organizationGarden(organizationId, managerId);
    // The Contributor holds the Member role across the organization, which can view `visible`.
    // An override with the Student role, which has no view, hides `hidden` from them. The manager
    // can see both.
    await setGardenPermission(db, organizationId, {
      organizationMembershipId: contributorMembershipId,
      gardenId: hidden.id,
      resourceRoleId: await roleId("Student"),
    });
    const visibleBed = await createGardenBed(managerId, visible.id, { name: "V" });
    const hiddenBed = await createGardenBed(managerId, hidden.id, { name: "H" });
    await plant(managerId, visibleBed.id, { initialQuantityUnit: "crowns" });
    await plant(managerId, hiddenBed.id, { initialQuantityUnit: "secret units" });

    const units = await listUnits(contributor, bed.id);

    expect(units.elsewhere).toEqual([{ unit: "crowns", count: 1 }]);
    const managerUnits = await listUnits(managerId, bed.id);
    expect(managerUnits.elsewhere.map((entry) => entry.unit).sort()).toEqual([
      "crowns",
      "secret units",
    ]);
  });

  it("never mixes in another organization's or another person's units", async () => {
    const { ownerId, bed } = await personalSetup();
    const stranger = await personalSetup();
    await plant(stranger.ownerId, stranger.bed.id, { initialQuantityUnit: "bushels" });
    const { managerId, bed: orgBed } = await organizationSetup();
    await plant(managerId, orgBed.id, { initialQuantityUnit: "trays" });

    const units = await listUnits(ownerId, bed.id);

    expect(units).toEqual({ thisGarden: [], elsewhere: [] });
  });

  it("is hidden from people who can't see the bed", async () => {
    const { student, outsider, bed } = await organizationSetup();

    expect(await errorStatus(listUnits(student, bed.id))).toBe(404);
    expect(await errorStatus(listUnits(outsider, bed.id))).toBe(404);
  });
});
