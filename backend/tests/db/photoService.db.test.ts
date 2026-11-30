import { eq, inArray, like, or } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "../../src/db/index.js";
import { photo, planting, storedFile } from "../../src/db/schema/index.js";
import { PHOTO_BUCKET } from "../../src/lib/photoStorage.js";
import { supabaseAdmin } from "../../src/lib/supabase.js";
import { setGardenPermission } from "../../src/repositories/gardenPermissionRepository.js";
import { findBuiltInRole } from "../../src/repositories/resourceRoleRepository.js";
import { deleteGardenBed } from "../../src/services/gardenBedService.js";
import { createGarden, deleteGarden, getGarden } from "../../src/services/gardenService.js";
import {
  attachPhoto,
  deletePhoto,
  listPhotos,
  MAX_PLANTING_PHOTOS,
  PLANTING_PHOTOS_FULL,
  startPhotoUpload,
} from "../../src/services/photoService.js";
import { addBed, nextCell } from "./support/beds.js";
import { errorMessage, errorStatus } from "./support/errors.js";
import { createFixtures } from "./support/fixtures.js";

const fixtures = createFixtures();
const plantingIds: string[] = [];

const MISSING_ID = "00000000-0000-4000-8000-000000000000";
const IMAGE = Buffer.from("not really an image, but Storage only checks the declared type");
const PAGE = { limit: 20 };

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

// Added directly, because the endpoints that create plantings belong to another ticket.
async function addPlanting(bedId: string, userId: string) {
  const [created] = await db
    .insert(planting)
    .values({
      gardenBedId: bedId,
      ...nextCell(bedId),
      cropName: "Tomato",
      plantedAt: new Date("2026-03-15T12:00:00Z"),
      initialQuantity: "6",
      initialQuantityUnit: "plants",
      createdByUserId: userId,
    })
    .returning();
  if (!created) throw new Error("Failed to create test planting");
  plantingIds.push(created.id);
  return created;
}

async function personalSetup() {
  const ownerId = await fixtures.user("Maya", "Lopez");
  const garden = await createGarden(ownerId, { name: "Back yard" });
  fixtures.trackGarden(garden.id);
  const bed = await addBed(ownerId, garden.id, { name: "Bed A" });
  return { ownerId, bed, plantingRow: await addPlanting(bed.id, ownerId) };
}

// An organization with one person in each of these roles. The garden is hidden from Contributors,
// so noAccess is a member who can't see it.
async function organizationSetup() {
  const managerId = await fixtures.user("Maya", "Lopez");
  const { organization } = await fixtures.organizationWithManager(managerId);
  const member = await fixtures.user("Sam", "Chen");
  const noAccess = await fixtures.user("Stu", "Dent");
  const outsider = await fixtures.user("Sue", "Stranger");
  const contributor = await fixtures.user("Priya", "Nair");
  await fixtures.member(organization.id, member, "Viewer");
  await fixtures.member(organization.id, noAccess, "Contributor");
  const contributorMembership = await fixtures.member(organization.id, contributor, "Viewer");
  const garden = await fixtures.organizationGarden(organization.id, managerId);
  await fixtures.hideGardenFromRole(garden.id, "Contributor");
  await setGardenPermission(db, organization.id, {
    organizationMembershipId: contributorMembership.id,
    gardenId: garden.id,
    resourceRoleId: await roleId("Contributor"),
  });
  const bed = await addBed(managerId, garden.id, { name: "Bed A" });
  const plantingRow = await addPlanting(bed.id, managerId);
  return { managerId, member, noAccess, outsider, contributor, bed, plantingRow };
}

const PNG_DETAILS = {
  filename: "tomato.png",
  mediaType: "image/png" as const,
  byteSize: IMAGE.length,
};

// Sends the file to the signed link the way a client does.
async function sendFile(uploadUrl: string, body: Buffer = IMAGE, contentType = "image/png") {
  const res = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: new Uint8Array(body),
  });
  if (!res.ok) throw new Error(`Upload failed: ${res.status} ${await res.text()}`);
}

async function addPhoto(userId: string, plantingId: string, caption?: string) {
  const { storedFileId, uploadUrl } = await startPhotoUpload(userId, plantingId, PNG_DETAILS);
  await sendFile(uploadUrl);
  return attachPhoto(userId, plantingId, { storedFileId, caption });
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

describe("adding a photo", () => {
  it("uploads a file and attaches it to the planting", async () => {
    const { ownerId, plantingRow } = await personalSetup();

    const added = await addPhoto(ownerId, plantingRow.id, "First leaves");

    expect(added).toMatchObject({ plantingId: plantingRow.id, caption: "First leaves" });
    expect(await fileExists(await objectKeyOf(added.storedFileId))).toBe(true);
  });

  it("keeps a photo pending until it is attached", async () => {
    const { ownerId, plantingRow } = await personalSetup();

    const { uploadUrl } = await startPhotoUpload(ownerId, plantingRow.id, PNG_DETAILS);
    await sendFile(uploadUrl);

    expect((await listPhotos(ownerId, plantingRow.id, PAGE)).items).toEqual([]);
  });

  it("stores each file under its planting, with its real type's extension", async () => {
    const { ownerId, plantingRow } = await personalSetup();

    const { storedFileId } = await startPhotoUpload(ownerId, plantingRow.id, {
      filename: "../../odd name.png",
      mediaType: "image/jpeg",
      byteSize: IMAGE.length,
    });

    expect(await objectKeyOf(storedFileId)).toMatch(
      new RegExp(`^plantings/${plantingRow.id}/[0-9a-f-]{36}\\.jpg$`),
    );
  });

  it("refuses to attach a file that hasn't been uploaded", async () => {
    const { ownerId, plantingRow } = await personalSetup();
    const { storedFileId } = await startPhotoUpload(ownerId, plantingRow.id, PNG_DETAILS);

    const status = await errorStatus(attachPhoto(ownerId, plantingRow.id, { storedFileId }));

    expect(status).toBe(409);
  });

  it(`stops at ${MAX_PLANTING_PHOTOS} photos on a planting`, async () => {
    const { ownerId, plantingRow } = await personalSetup();
    // All but the last place, filled straight in the database: only the count matters here.
    const files = await db
      .insert(storedFile)
      .values(
        Array.from({ length: MAX_PLANTING_PHOTOS - 1 }, (_, i) => ({
          storageBucket: PHOTO_BUCKET,
          storageObjectKey: `plantings/${plantingRow.id}/filler-${i}.png`,
          originalFilename: `filler-${i}.png`,
          mediaType: "image/png",
          byteSize: IMAGE.length,
          uploadedByUserId: ownerId,
        })),
      )
      .returning({ id: storedFile.id });
    await db
      .insert(photo)
      .values(files.map((file) => ({ storedFileId: file.id, plantingId: plantingRow.id })));

    await addPhoto(ownerId, plantingRow.id);
    const refused = addPhoto(ownerId, plantingRow.id);

    expect(await errorStatus(refused)).toBe(409);
    expect(await errorMessage(addPhoto(ownerId, plantingRow.id))).toBe(PLANTING_PHOTOS_FULL);
    const rows = await db.select().from(photo).where(eq(photo.plantingId, plantingRow.id));
    expect(rows).toHaveLength(MAX_PLANTING_PHOTOS);
  });

  it("refuses to attach the same file twice", async () => {
    const { ownerId, plantingRow } = await personalSetup();
    const added = await addPhoto(ownerId, plantingRow.id);

    const status = await errorStatus(
      attachPhoto(ownerId, plantingRow.id, { storedFileId: added.storedFileId }),
    );

    expect(status).toBe(409);
  });

  it.each([
    ["size", Buffer.from("short"), "image/png"],
    ["type", IMAGE, "image/jpeg"],
  ])("removes a file of a different %s than promised", async (_name, body, contentType) => {
    const { ownerId, plantingRow } = await personalSetup();
    const { storedFileId, uploadUrl } = await startPhotoUpload(
      ownerId,
      plantingRow.id,
      PNG_DETAILS,
    );
    const objectKey = await objectKeyOf(storedFileId);
    await sendFile(uploadUrl, body, contentType);

    const status = await errorStatus(attachPhoto(ownerId, plantingRow.id, { storedFileId }));

    expect(status).toBe(400);
    expect(await fileExists(objectKey)).toBe(false);
    expect(await db.select().from(storedFile).where(eq(storedFile.id, storedFileId))).toEqual([]);
  });

  it("won't accept a file type the bucket doesn't allow", async () => {
    const { ownerId, plantingRow } = await personalSetup();
    const { uploadUrl } = await startPhotoUpload(ownerId, plantingRow.id, PNG_DETAILS);

    await expect(sendFile(uploadUrl, IMAGE, "application/pdf")).rejects.toThrow("Upload failed");
  });

  it("can't overwrite a photo using its upload link", async () => {
    const { ownerId, plantingRow } = await personalSetup();
    const { storedFileId, uploadUrl } = await startPhotoUpload(
      ownerId,
      plantingRow.id,
      PNG_DETAILS,
    );
    await sendFile(uploadUrl);
    await attachPhoto(ownerId, plantingRow.id, { storedFileId });

    await expect(sendFile(uploadUrl, Buffer.from("replaced"))).rejects.toThrow("Upload failed");
  });

  it("won't attach someone else's upload, or an upload for another planting", async () => {
    const { managerId, contributor, bed, plantingRow } = await organizationSetup();
    const otherPlanting = await addPlanting(bed.id, managerId);
    const { storedFileId, uploadUrl } = await startPhotoUpload(
      contributor,
      plantingRow.id,
      PNG_DETAILS,
    );
    await sendFile(uploadUrl);

    const statuses = await Promise.all([
      errorStatus(attachPhoto(managerId, plantingRow.id, { storedFileId })),
      errorStatus(attachPhoto(contributor, otherPlanting.id, { storedFileId })),
      errorStatus(attachPhoto(contributor, plantingRow.id, { storedFileId: MISSING_ID })),
    ]);

    expect(statuses).toEqual([404, 404, 404]);
  });

  it("follows the caller's capabilities on the planting's garden", async () => {
    const { managerId, member, noAccess, outsider, contributor, plantingRow } =
      await organizationSetup();

    const allowed = await Promise.all([
      startPhotoUpload(managerId, plantingRow.id, PNG_DETAILS),
      startPhotoUpload(contributor, plantingRow.id, PNG_DETAILS),
    ]);
    const statuses = await Promise.all([
      errorStatus(startPhotoUpload(member, plantingRow.id, PNG_DETAILS)),
      errorStatus(startPhotoUpload(noAccess, plantingRow.id, PNG_DETAILS)),
      errorStatus(startPhotoUpload(outsider, plantingRow.id, PNG_DETAILS)),
      errorStatus(startPhotoUpload(outsider, MISSING_ID, PNG_DETAILS)),
    ]);

    expect(allowed).toHaveLength(2);
    expect(statuses).toEqual([403, 404, 404, 404]);
  });

  it("answers the same for a planting the caller can't see as for one that doesn't exist", async () => {
    const { outsider, plantingRow } = await organizationSetup();

    const hidden = await errorMessage(startPhotoUpload(outsider, plantingRow.id, PNG_DETAILS));
    const missing = await errorMessage(startPhotoUpload(outsider, MISSING_ID, PNG_DETAILS));

    expect(hidden).toBe(missing);
  });
});

describe("listPhotos", () => {
  it("gives a link that opens the file, without exposing where it is stored", async () => {
    const { ownerId, plantingRow } = await personalSetup();
    await addPhoto(ownerId, plantingRow.id, "First leaves");

    const { items } = await listPhotos(ownerId, plantingRow.id, PAGE);
    const opened = await fetch(items[0]?.url ?? "");

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ caption: "First leaves", mediaType: "image/png" });
    expect(items[0]).not.toHaveProperty("storageObjectKey");
    expect(opened.status).toBe(200);
    expect(Buffer.from(await opened.arrayBuffer()).equals(IMAGE)).toBe(true);
  });

  it("pages through photos, oldest first", async () => {
    const { ownerId, plantingRow } = await personalSetup();
    await addPhoto(ownerId, plantingRow.id, "One");
    await addPhoto(ownerId, plantingRow.id, "Two");

    const first = await listPhotos(ownerId, plantingRow.id, { limit: 1 });
    const second = await listPhotos(ownerId, plantingRow.id, {
      limit: 1,
      after: first.next ?? undefined,
    });

    expect(first.items.map((item) => item.caption)).toEqual(["One"]);
    expect(second.items.map((item) => item.caption)).toEqual(["Two"]);
    expect(second.next).toBeNull();
  });

  it("shows photos to anyone with view, and no one else", async () => {
    const { managerId, member, noAccess, outsider, plantingRow } = await organizationSetup();
    await addPhoto(managerId, plantingRow.id);

    const seen = await listPhotos(member, plantingRow.id, PAGE);
    const statuses = await Promise.all([
      errorStatus(listPhotos(noAccess, plantingRow.id, PAGE)),
      errorStatus(listPhotos(outsider, plantingRow.id, PAGE)),
    ]);

    expect(seen.items).toHaveLength(1);
    expect(statuses).toEqual([404, 404]);
  });

  it("never shows a photo in someone else's personal garden", async () => {
    const { ownerId, plantingRow } = await personalSetup();
    const { managerId } = await organizationSetup();
    await addPhoto(ownerId, plantingRow.id);

    expect(await errorStatus(listPhotos(managerId, plantingRow.id, PAGE))).toBe(404);
  });
});

describe("deletePhoto", () => {
  it("removes the photo, its record and its file", async () => {
    const { ownerId, plantingRow } = await personalSetup();
    const added = await addPhoto(ownerId, plantingRow.id);
    const objectKey = await objectKeyOf(added.storedFileId);

    await deletePhoto(ownerId, added.id);

    expect((await listPhotos(ownerId, plantingRow.id, PAGE)).items).toEqual([]);
    expect(await db.select().from(storedFile).where(eq(storedFile.id, added.storedFileId))).toEqual(
      [],
    );
    expect(await fileExists(objectKey)).toBe(false);
  });

  it("lets a Contributor delete any photo, since they can edit plantings", async () => {
    const { managerId, contributor, plantingRow } = await organizationSetup();
    const own = await addPhoto(contributor, plantingRow.id);
    const others = await addPhoto(managerId, plantingRow.id);

    await deletePhoto(contributor, own.id);
    await deletePhoto(contributor, others.id);

    expect((await listPhotos(managerId, plantingRow.id, PAGE)).items).toEqual([]);
  });

  it("lets someone who can edit plantings delete anyone's photo", async () => {
    const { managerId, contributor, plantingRow } = await organizationSetup();
    const added = await addPhoto(contributor, plantingRow.id);

    await deletePhoto(managerId, added.id);

    expect((await listPhotos(managerId, plantingRow.id, PAGE)).items).toEqual([]);
  });

  it("refuses people who can only view, and hides the photo from people who can't", async () => {
    const { managerId, member, noAccess, outsider, plantingRow } = await organizationSetup();
    const added = await addPhoto(managerId, plantingRow.id);

    const statuses = await Promise.all([
      errorStatus(deletePhoto(member, added.id)),
      errorStatus(deletePhoto(noAccess, added.id)),
      errorStatus(deletePhoto(outsider, added.id)),
      errorStatus(deletePhoto(outsider, MISSING_ID)),
    ]);

    expect(statuses).toEqual([403, 404, 404, 404]);
  });

  it("keeps the photo if Storage can't remove the file", async () => {
    const { ownerId, plantingRow } = await personalSetup();
    const added = await addPhoto(ownerId, plantingRow.id);
    const fileApi = Object.getPrototypeOf(supabaseAdmin.storage.from(PHOTO_BUCKET));
    vi.spyOn(fileApi, "remove").mockResolvedValueOnce({ data: null, error: new Error("down") });

    const status = await errorStatus(deletePhoto(ownerId, added.id));

    expect(status).toBe(500);
    expect((await listPhotos(ownerId, plantingRow.id, PAGE)).items).toHaveLength(1);
  });
});

describe("deleteGardenBed", () => {
  it("removes the files of its plantings, attached or pending", async () => {
    const { ownerId, bed, plantingRow } = await personalSetup();
    const added = await addPhoto(ownerId, plantingRow.id);
    const pending = await startPhotoUpload(ownerId, plantingRow.id, PNG_DETAILS);
    await sendFile(pending.uploadUrl);
    const attachedKey = await objectKeyOf(added.storedFileId);
    const pendingKey = await objectKeyOf(pending.storedFileId);

    await deleteGardenBed(ownerId, bed.id);

    expect(await fileExists(attachedKey)).toBe(false);
    expect(await fileExists(pendingKey)).toBe(false);
    expect(
      await db
        .select()
        .from(storedFile)
        .where(inArray(storedFile.id, [added.storedFileId, pending.storedFileId])),
    ).toEqual([]);
  });

  it("leaves other beds' files alone", async () => {
    const { ownerId, bed, plantingRow } = await personalSetup();
    const otherBed = await addBed(ownerId, bed.gardenId, { name: "Bed B" });
    const otherPlanting = await addPlanting(otherBed.id, ownerId);
    await addPhoto(ownerId, plantingRow.id);
    const kept = await addPhoto(ownerId, otherPlanting.id);

    await deleteGardenBed(ownerId, bed.id);

    expect(await fileExists(await objectKeyOf(kept.storedFileId))).toBe(true);
  });

  it("keeps the bed if Storage can't remove its files", async () => {
    const { ownerId, bed, plantingRow } = await personalSetup();
    await addPhoto(ownerId, plantingRow.id);
    const fileApi = Object.getPrototypeOf(supabaseAdmin.storage.from(PHOTO_BUCKET));
    vi.spyOn(fileApi, "remove").mockResolvedValueOnce({ data: null, error: new Error("down") });

    const status = await errorStatus(deleteGardenBed(ownerId, bed.id));

    expect(status).toBe(500);
    expect((await listPhotos(ownerId, plantingRow.id, PAGE)).items).toHaveLength(1);
  });
});

describe("deleteGarden", () => {
  it("removes the files of every planting in every bed, attached or pending", async () => {
    const { ownerId, bed, plantingRow } = await personalSetup();
    const otherBed = await addBed(ownerId, bed.gardenId, { name: "Bed B" });
    const otherPlanting = await addPlanting(otherBed.id, ownerId);
    const attached = await addPhoto(ownerId, plantingRow.id);
    const inOtherBed = await addPhoto(ownerId, otherPlanting.id);
    const pending = await startPhotoUpload(ownerId, otherPlanting.id, PNG_DETAILS);
    await sendFile(pending.uploadUrl);
    const keys = await Promise.all(
      [attached.storedFileId, inOtherBed.storedFileId, pending.storedFileId].map(objectKeyOf),
    );

    await deleteGarden(ownerId, bed.gardenId);

    expect(await Promise.all(keys.map(fileExists))).toEqual([false, false, false]);
    expect(
      await db
        .select()
        .from(storedFile)
        .where(
          inArray(storedFile.id, [
            attached.storedFileId,
            inOtherBed.storedFileId,
            pending.storedFileId,
          ]),
        ),
    ).toEqual([]);
  });

  it("leaves other gardens' files alone", async () => {
    const { ownerId, bed, plantingRow } = await personalSetup();
    const other = await createGarden(ownerId, { name: "Front yard" });
    fixtures.trackGarden(other.id);
    const otherBed = await addBed(ownerId, other.id, { name: "Bed Z" });
    const otherPlanting = await addPlanting(otherBed.id, ownerId);
    await addPhoto(ownerId, plantingRow.id);
    const kept = await addPhoto(ownerId, otherPlanting.id);

    await deleteGarden(ownerId, bed.gardenId);

    expect(await fileExists(await objectKeyOf(kept.storedFileId))).toBe(true);
  });

  it("keeps the garden if Storage can't remove its files", async () => {
    const { ownerId, bed, plantingRow } = await personalSetup();
    await addPhoto(ownerId, plantingRow.id);
    const fileApi = Object.getPrototypeOf(supabaseAdmin.storage.from(PHOTO_BUCKET));
    vi.spyOn(fileApi, "remove").mockResolvedValueOnce({ data: null, error: new Error("down") });

    const status = await errorStatus(deleteGarden(ownerId, bed.gardenId));

    expect(status).toBe(500);
    expect((await getGarden(ownerId, bed.gardenId)).id).toBe(bed.gardenId);
    expect((await listPhotos(ownerId, plantingRow.id, PAGE)).items).toHaveLength(1);
  });
});
