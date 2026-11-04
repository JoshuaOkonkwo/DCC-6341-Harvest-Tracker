import { and, eq, inArray, like, sql } from "drizzle-orm";
import { gardenBed, photo, planting, storedFile } from "../db/schema/index.js";
import type { Executor } from "./executor.js";

export type NewStoredFile = {
  storageBucket: string;
  storageObjectKey: string;
  originalFilename: string;
  mediaType: string;
  byteSize: number;
  uploadedByUserId: string;
};

export async function insertStoredFile(executor: Executor, input: NewStoredFile) {
  const [created] = await executor.insert(storedFile).values(input).returning();
  if (!created) throw new Error("Failed to create stored file");
  return created;
}

export async function findStoredFile(executor: Executor, storedFileId: string) {
  const [found] = await executor.select().from(storedFile).where(eq(storedFile.id, storedFileId));
  return found;
}

export async function storedFileHasPhoto(executor: Executor, storedFileId: string) {
  const [found] = await executor
    .select({ id: photo.id })
    .from(photo)
    .where(eq(photo.storedFileId, storedFileId));
  return found !== undefined;
}

export async function removeStoredFiles(executor: Executor, storedFileIds: string[]) {
  if (storedFileIds.length === 0) return;
  await executor.delete(storedFile).where(inArray(storedFile.id, storedFileIds));
}

// Every file in a folder, attached or still pending. Folder names come from ids, so they hold no
// characters that mean something to LIKE.
export async function listStoredFilesInFolder(executor: Executor, folder: string, bucket: string) {
  return executor
    .select({ id: storedFile.id, storageObjectKey: storedFile.storageObjectKey })
    .from(storedFile)
    .where(
      and(like(storedFile.storageObjectKey, `${folder}%`), eq(storedFile.storageBucket, bucket)),
    );
}

// Every file of every planting in every bed of the garden, attached or still pending.
export async function listStoredFilesInGarden(
  executor: Executor,
  gardenId: string,
  bucket: string,
) {
  return executor
    .select({ id: storedFile.id, storageObjectKey: storedFile.storageObjectKey })
    .from(storedFile)
    .innerJoin(
      planting,
      sql`${storedFile.storageObjectKey} like 'plantings/' || ${planting.id}::text || '/%'`,
    )
    .innerJoin(gardenBed, eq(gardenBed.id, planting.gardenBedId))
    .where(and(eq(gardenBed.gardenId, gardenId), eq(storedFile.storageBucket, bucket)));
}

// Every file for a planting in the bed, attached or still pending. A photo's file is stored under
// its planting's id, which also finds pending ones, since they have no photo row yet.
export async function listStoredFilesInBed(executor: Executor, bedId: string, bucket: string) {
  return executor
    .select({ id: storedFile.id, storageObjectKey: storedFile.storageObjectKey })
    .from(storedFile)
    .innerJoin(
      planting,
      sql`${storedFile.storageObjectKey} like 'plantings/' || ${planting.id}::text || '/%'`,
    )
    .where(and(eq(planting.gardenBedId, bedId), eq(storedFile.storageBucket, bucket)));
}
