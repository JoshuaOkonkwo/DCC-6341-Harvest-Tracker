import { and, asc, eq } from "drizzle-orm";
import { gardenBed, photo, planting, storedFile } from "../db/schema/index.js";
import type { Executor } from "./executor.js";
import { afterCursor, createdAtText, toPage, type PageCursor } from "./keysetPage.js";

// Which garden a planting is in, since access is decided on the garden.
export async function findPlantingGarden(executor: Executor, plantingId: string) {
  const [found] = await executor
    .select({ gardenId: gardenBed.gardenId })
    .from(planting)
    .innerJoin(gardenBed, eq(planting.gardenBedId, gardenBed.id))
    .where(eq(planting.id, plantingId));
  return found;
}

// Returns nothing if the file already has a photo.
export async function insertPhoto(
  executor: Executor,
  input: { storedFileId: string; plantingId: string; caption?: string },
) {
  const [created] = await executor
    .insert(photo)
    .values(input)
    .onConflictDoNothing({ target: photo.storedFileId })
    .returning();
  return created;
}

// A planting's photos, oldest first.
export async function listPhotosOfPlanting(
  executor: Executor,
  plantingId: string,
  options: { limit: number; after?: PageCursor },
) {
  const rows = await executor
    .select({
      id: photo.id,
      plantingId: photo.plantingId,
      caption: photo.caption,
      createdAt: photo.createdAt,
      createdAtExact: createdAtText(photo.createdAt),
      mediaType: storedFile.mediaType,
      uploadedByUserId: storedFile.uploadedByUserId,
      storageObjectKey: storedFile.storageObjectKey,
    })
    .from(photo)
    .innerJoin(storedFile, eq(photo.storedFileId, storedFile.id))
    .where(
      and(
        eq(photo.plantingId, plantingId),
        afterCursor({ createdAt: photo.createdAt, id: photo.id }, options.after, "asc"),
      ),
    )
    .orderBy(asc(photo.createdAt), asc(photo.id))
    .limit(options.limit + 1);
  return toPage(rows, options.limit, (row) => row.id);
}

// A photo with its file, and the garden that decides who can reach it.
export async function findPhotoDetails(executor: Executor, photoId: string) {
  const [found] = await executor
    .select({
      id: photo.id,
      storedFileId: storedFile.id,
      storageObjectKey: storedFile.storageObjectKey,
      uploadedByUserId: storedFile.uploadedByUserId,
      gardenId: gardenBed.gardenId,
    })
    .from(photo)
    .innerJoin(storedFile, eq(photo.storedFileId, storedFile.id))
    .innerJoin(planting, eq(photo.plantingId, planting.id))
    .innerJoin(gardenBed, eq(planting.gardenBedId, gardenBed.id))
    .where(eq(photo.id, photoId));
  return found;
}

export async function removePhoto(executor: Executor, photoId: string) {
  await executor.delete(photo).where(eq(photo.id, photoId));
}
