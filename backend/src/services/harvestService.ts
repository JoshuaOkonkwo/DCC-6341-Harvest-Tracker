import { httpError } from "../lib/httpError.js";
import { removePhotoFiles } from "../lib/photoStorage.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import {
  findHarvestWithGarden,
  insertHarvest,
  listFilesOfHarvest,
  listHarvestsOfPlanting,
  lockHarvestPlantings,
  removeHarvest,
  updateHarvest,
  type HarvestChanges,
} from "../repositories/harvestRepository.js";
import type { PageCursor } from "../repositories/keysetPage.js";
import { insertPhoto, listPhotosOfHarvests } from "../repositories/photoRepository.js";
import { removeStoredFiles } from "../repositories/storedFileRepository.js";
import { requireGardenCapability } from "./gardenAccess.js";
import {
  PHOTO_ALREADY_ADDED,
  findAttachableFile,
  requireUploadedAsPromised,
  withViewUrls,
} from "./photoService.js";
import { requirePlantingCapability } from "./plantingService.js";
import { followHarvests } from "./plantingStages.js";
import { requireRoomForHarvest } from "./limits.js";

export type HarvestPage = { limit: number; after?: PageCursor };

// A photo to attach: a file already uploaded through the planting's photo uploads.
export type HarvestPhotoInput = { storedFileId: string; caption?: string };

// What a request to record a harvest carries, after validation. harvestedAt is an ISO date-time
// whose day is the harvest's date; the route has already checked it isn't after today.
export type HarvestInput = {
  harvestedAt: string;
  yieldQuantity: string;
  yieldUnit: string;
  destination?: string | null;
  notes?: string | null;
  photos: HarvestPhotoInput[];
};

// What a request to change a harvest carries, after validation: only the fields to change, at least
// one. null clears destination and notes.
export type HarvestUpdate = {
  harvestedAt?: string;
  yieldQuantity?: string;
  yieldUnit?: string;
  destination?: string | null;
  notes?: string | null;
};

const HARVEST_NOT_FOUND = "Harvest not found.";

// The calendar day of a date stored at noon UTC, as "YYYY-MM-DD".
function dayOf(date: Date) {
  return date.toISOString().slice(0, 10);
}

// A harvest and a planting are both calendar days, so a harvest on the planting day is fine and
// one before it isn't.
function requireNotBeforePlanting(harvestedAt: Date, plantedAt: Date) {
  if (dayOf(harvestedAt) < dayOf(plantedAt)) {
    throw httpError(
      400,
      `Invalid harvest details: harvestedAt: Can't be before the planting date (${dayOf(plantedAt)})`,
    );
  }
}

async function withPhotos<T extends { id: string }>(
  harvests: T[],
  photoRows: Awaited<ReturnType<typeof listPhotosOfHarvests>>,
) {
  const photos = await withViewUrls(photoRows);
  return harvests.map((item) => ({
    ...item,
    photos: photos.filter((p) => p.harvestId === item.id).map(({ harvestId: _harvest, ...p }) => p),
  }));
}

// The person who records it is saved with it. Access is checked first, so someone who can't see the
// planting learns nothing about it from the other errors. A finished planting can still be
// harvested, since the last pick is often logged after the crop is marked finished. Photos must
// already be uploaded through the planting's photo uploads; Storage is checked between the two
// transactions, since it is outside the database. The harvest and its photos are saved together or
// not at all, along with the harvest stages it reaches.
export async function createHarvest(userId: string, plantingId: string, input: HarvestInput) {
  const harvestedAt = new Date(input.harvestedAt);
  const files = await inTransaction(async (tx) => {
    const { planting, capabilities } = await requirePlantingCapability(tx, {
      plantingId,
      userId,
      capability: "add_harvest",
      denied: "You do not have permission to record harvests for this planting.",
    });
    if (input.photos.length > 0 && !capabilities.includes("upload_photo")) {
      throw httpError(403, "You do not have permission to add photos to this planting.");
    }
    requireNotBeforePlanting(harvestedAt, planting.plantedAt);
    const found = [];
    for (const { storedFileId } of input.photos) {
      found.push(await findAttachableFile(tx, { userId, plantingId, storedFileId }));
    }
    return found;
  });

  for (const file of files) await requireUploadedAsPromised(file);

  const { created, photoRows } = await inTransaction(async (tx) => {
    await lockHarvestPlantings(tx, [plantingId]);
    // A whole-garden replacement may have changed the planting or its date during file checks.
    const { planting, capabilities } = await requirePlantingCapability(tx, {
      plantingId,
      userId,
      capability: "add_harvest",
      denied: "You do not have permission to record harvests for this planting.",
    });
    if (input.photos.length > 0 && !capabilities.includes("upload_photo")) {
      throw httpError(403, "You do not have permission to add photos to this planting.");
    }
    requireNotBeforePlanting(harvestedAt, planting.plantedAt);
    await requireRoomForHarvest(tx, plantingId);
    const saved = await insertHarvest(tx, {
      plantingId,
      harvestedAt,
      yieldQuantity: input.yieldQuantity,
      yieldUnit: input.yieldUnit,
      destination: input.destination,
      notes: input.notes,
      recordedByUserId: userId,
    });
    for (const { storedFileId, caption } of input.photos) {
      const attached = await insertPhoto(tx, { storedFileId, harvestId: saved.id, caption });
      if (!attached) throw httpError(409, PHOTO_ALREADY_ADDED);
    }
    await followHarvests(tx, plantingId);
    return { created: saved, photoRows: await listPhotosOfHarvests(tx, [saved.id]) };
  });
  const [withAll] = await withPhotos([created], photoRows);
  return withAll;
}

export async function listHarvests(userId: string, plantingId: string, page: HarvestPage) {
  const { items, next, photoRows } = await inTransaction(async (tx) => {
    await requirePlantingCapability(tx, {
      plantingId,
      userId,
      capability: "view",
      denied: "You do not have permission to see this planting.",
    });
    const found = await listHarvestsOfPlanting(tx, plantingId, page);
    const ids = found.items.map((item) => item.id);
    return { ...found, photoRows: await listPhotosOfHarvests(tx, ids) };
  });
  return { items: await withPhotos(items, photoRows), next };
}

// Someone who can't see the harvest's garden is told it doesn't exist.
export async function getHarvest(userId: string, harvestId: string) {
  const { found, photoRows } = await inTransaction(async (tx) => {
    const result = await findHarvestWithGarden(tx, harvestId);
    if (!result) throw httpError(404, HARVEST_NOT_FOUND);
    await requireGardenCapability(tx, {
      gardenId: result.gardenId,
      userId,
      capability: "view",
      denied: "You do not have permission to see this harvest.",
      notFound: HARVEST_NOT_FOUND,
    });
    return { found: result.harvest, photoRows: await listPhotosOfHarvests(tx, [harvestId]) };
  });
  const [withAll] = await withPhotos([found], photoRows);
  return withAll;
}

// Finds a harvest the person may change or delete. Someone who can't see its garden is told it
// doesn't exist. There is no capability of its own for this, so it follows the rule for photos:
// anyone with edit_planting may fix any harvest, and whoever recorded one may fix their own while
// they can still record harvests. Anyone else who can see it gets a 403.
async function requireChangeableHarvest(
  tx: Executor,
  request: { harvestId: string; userId: string; denied: string },
) {
  const found = await findHarvestWithGarden(tx, request.harvestId);
  if (!found) throw httpError(404, HARVEST_NOT_FOUND);
  const { capabilities } = await requireGardenCapability(tx, {
    gardenId: found.gardenId,
    userId: request.userId,
    capability: "view",
    denied: "You do not have permission to see this harvest.",
    notFound: HARVEST_NOT_FOUND,
  });
  const recordedIt =
    found.harvest.recordedByUserId === request.userId && capabilities.includes("add_harvest");
  if (!capabilities.includes("edit_planting") && !recordedIt) {
    throw httpError(403, request.denied);
  }
  await lockHarvestPlantings(tx, [found.harvest.plantingId]);
  const current = await findHarvestWithGarden(tx, request.harvestId);
  if (!current) throw httpError(404, HARVEST_NOT_FOUND);
  return current;
}

// Changes only the fields sent. A new date follows the same rule as when recording: not before the
// planting's day (the route has checked it isn't after today). The person who recorded it stays
// recordedByUserId, whoever makes the change.
export async function updateHarvestDetails(
  userId: string,
  harvestId: string,
  update: HarvestUpdate,
) {
  const { updated, photoRows } = await inTransaction(async (tx) => {
    const found = await requireChangeableHarvest(tx, {
      harvestId,
      userId,
      denied: "You do not have permission to change this harvest.",
    });
    const { harvestedAt, ...rest } = update;
    const changes: HarvestChanges = rest;
    if (harvestedAt !== undefined) {
      changes.harvestedAt = new Date(harvestedAt);
      requireNotBeforePlanting(changes.harvestedAt, found.planting.plantedAt);
    }
    const saved = await updateHarvest(tx, harvestId, changes);
    if (!saved) throw httpError(404, HARVEST_NOT_FOUND);
    // A new date can change which harvests are the first and second.
    if (changes.harvestedAt !== undefined) await followHarvests(tx, saved.plantingId);
    return { updated: saved, photoRows: await listPhotosOfHarvests(tx, [harvestId]) };
  });
  const [withAll] = await withPhotos([updated], photoRows);
  return withAll;
}

// Deletes the harvest, its photos, and their files, and the harvest stages that no longer have enough
// harvests. Storage is outside the database, so its files go
// last: if Storage fails, the transaction undoes the rest and the delete can be retried.
export async function deleteHarvest(userId: string, harvestId: string) {
  return inTransaction(async (tx) => {
    const found = await requireChangeableHarvest(tx, {
      harvestId,
      userId,
      denied: "You do not have permission to delete this harvest.",
    });
    const files = await listFilesOfHarvest(tx, harvestId);
    if (!(await removeHarvest(tx, harvestId))) throw httpError(404, HARVEST_NOT_FOUND);
    await followHarvests(tx, found.harvest.plantingId);
    await removeStoredFiles(
      tx,
      files.map((file) => file.id),
    );
    await removePhotoFiles(files.map((file) => file.storageObjectKey));
  });
}
