import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import {
  gardenBed,
  growthObservation,
  harvest,
  photo,
  planting,
  storedFile,
} from "../db/schema/index.js";
import type { Executor } from "./executor.js";
import { afterCursor, createdAtText, toPage, type PageCursor } from "./keysetPage.js";

// Returns nothing if the file already has a photo. A photo belongs to a planting, an observation, or
// a harvest, so exactly one of the three ids is given. Photos are listed oldest first, and now()
// is the same for every row of a transaction, so clock_timestamp() keeps photos added together in
// the order they were added.
export async function insertPhoto(
  executor: Executor,
  input: { storedFileId: string; caption?: string } & (
    | { plantingId: string; growthObservationId?: never; harvestId?: never }
    | { growthObservationId: string; plantingId?: never; harvestId?: never }
    | { harvestId: string; plantingId?: never; growthObservationId?: never }
  ),
) {
  const [created] = await executor
    .insert(photo)
    .values({ ...input, createdAt: sql`clock_timestamp()` })
    .onConflictDoNothing({ target: photo.storedFileId })
    .returning();
  return created;
}

// How many photos a planting has of its own, not counting its observations' and harvests'.
export async function countPhotosOfPlanting(executor: Executor, plantingId: string) {
  const [row] = await executor
    .select({ total: count() })
    .from(photo)
    .where(eq(photo.plantingId, plantingId));
  return row?.total ?? 0;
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

// A photo with its file, and the garden that decides who can reach it. An observation's or a
// harvest's photo reaches its planting through the observation or harvest.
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
    .leftJoin(growthObservation, eq(photo.growthObservationId, growthObservation.id))
    .leftJoin(harvest, eq(photo.harvestId, harvest.id))
    .innerJoin(
      planting,
      eq(
        planting.id,
        sql`coalesce(${photo.plantingId}, ${growthObservation.plantingId}, ${harvest.plantingId})`,
      ),
    )
    .innerJoin(gardenBed, eq(planting.gardenBedId, gardenBed.id))
    .where(eq(photo.id, photoId));
  return found;
}

// The photos of these observations, oldest first, with what is needed to link to each file.
export async function listPhotosOfObservations(executor: Executor, observationIds: string[]) {
  if (observationIds.length === 0) return [];
  return executor
    .select({
      id: photo.id,
      growthObservationId: photo.growthObservationId,
      caption: photo.caption,
      createdAt: photo.createdAt,
      mediaType: storedFile.mediaType,
      uploadedByUserId: storedFile.uploadedByUserId,
      storageObjectKey: storedFile.storageObjectKey,
    })
    .from(photo)
    .innerJoin(storedFile, eq(photo.storedFileId, storedFile.id))
    .where(inArray(photo.growthObservationId, observationIds))
    .orderBy(asc(photo.createdAt), asc(photo.id));
}

// The photos of these harvests, oldest first, with what is needed to link to each file.
export async function listPhotosOfHarvests(executor: Executor, harvestIds: string[]) {
  if (harvestIds.length === 0) return [];
  return executor
    .select({
      id: photo.id,
      harvestId: photo.harvestId,
      caption: photo.caption,
      createdAt: photo.createdAt,
      mediaType: storedFile.mediaType,
      uploadedByUserId: storedFile.uploadedByUserId,
      storageObjectKey: storedFile.storageObjectKey,
    })
    .from(photo)
    .innerJoin(storedFile, eq(photo.storedFileId, storedFile.id))
    .where(inArray(photo.harvestId, harvestIds))
    .orderBy(asc(photo.createdAt), asc(photo.id));
}

export async function removePhoto(executor: Executor, photoId: string) {
  await executor.delete(photo).where(eq(photo.id, photoId));
}
