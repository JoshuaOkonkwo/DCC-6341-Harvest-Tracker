import { httpError } from "../lib/httpError.js";
import { PHOTO_BUCKET, plantingFolder, removePhotoFiles } from "../lib/photoStorage.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import { findVisibleGardenIdsOfOwner } from "../repositories/gardenRepository.js";
import type { PageCursor } from "../repositories/keysetPage.js";
import {
  countUnitsInGardens,
  findPlantingWithGarden,
  insertPlanting,
  listPlantingsInBed,
  patchPlanting,
  removePlanting,
  type PlantingChanges,
} from "../repositories/plantingRepository.js";
import {
  listStoredFilesInFolder,
  removeStoredFiles,
} from "../repositories/storedFileRepository.js";
import { requireGardenCapability } from "./gardenAccess.js";
import { requireBedCapability } from "./gardenBedService.js";

export type PlantingPage = { limit: number; after?: PageCursor };

// What a request to create a planting carries, after validation. plantedAt is an ISO date-time.
export type PlantingInput = {
  cropName: string;
  variety?: string | null;
  plantedAt: string;
  initialQuantity: string;
  initialQuantityUnit: string;
  notes?: string | null;
};

export type PlantingUpdate = Partial<PlantingInput>;

const PLANTING_NOT_FOUND = "Planting not found.";

// The most units each suggestion list returns.
const UNIT_LIMIT = 50;

// Finds a planting and checks the caller holds the capability on its garden. Anyone who can't see
// the garden is told the planting doesn't exist, the same answer as for one that doesn't. Used for
// plantings and for their photos.
export async function requirePlantingCapability(
  tx: Executor,
  request: { plantingId: string; userId: string; capability: string; denied: string },
) {
  const found = await findPlantingWithGarden(tx, request.plantingId);
  if (!found) throw httpError(404, PLANTING_NOT_FOUND);
  const { capabilities } = await requireGardenCapability(tx, {
    gardenId: found.gardenId,
    userId: request.userId,
    capability: request.capability,
    denied: request.denied,
    notFound: PLANTING_NOT_FOUND,
  });
  return { planting: found.planting, capabilities };
}

function toChanges(update: PlantingUpdate): PlantingChanges {
  const { plantedAt, ...rest } = update;
  return plantedAt === undefined ? rest : { ...rest, plantedAt: new Date(plantedAt) };
}

export async function listPlantings(userId: string, bedId: string, page: PlantingPage) {
  return inTransaction(async (tx) => {
    await requireBedCapability(tx, {
      bedId,
      userId,
      capability: "view",
      denied: "You do not have permission to see this garden bed.",
    });
    return listPlantingsInBed(tx, bedId, page);
  });
}

// The person who adds it is recorded with it.
export async function createPlanting(userId: string, bedId: string, input: PlantingInput) {
  return inTransaction(async (tx) => {
    const { capabilities } = await requireBedCapability(tx, {
      bedId,
      userId,
      capability: "create_planting",
      denied: "You do not have permission to add plantings to this garden bed.",
    });
    const created = await insertPlanting(tx, {
      ...input,
      plantedAt: new Date(input.plantedAt),
      gardenBedId: bedId,
      createdByUserId: userId,
    });
    return { ...created, capabilities };
  });
}

export async function getPlanting(userId: string, plantingId: string) {
  return inTransaction(async (tx) => {
    const { planting, capabilities } = await requirePlantingCapability(tx, {
      plantingId,
      userId,
      capability: "view",
      denied: "You do not have permission to see this planting.",
    });
    return { ...planting, capabilities };
  });
}

export async function updatePlanting(userId: string, plantingId: string, update: PlantingUpdate) {
  return inTransaction(async (tx) => {
    const { capabilities } = await requirePlantingCapability(tx, {
      plantingId,
      userId,
      capability: "edit_planting",
      denied: "You do not have permission to change this planting.",
    });
    const updated = await patchPlanting(tx, plantingId, toChanges(update));
    if (!updated) throw httpError(404, PLANTING_NOT_FOUND);
    return { ...updated, capabilities };
  });
}

// Deletes the planting, its photos, and their files, including uploads never attached. Storage is
// outside the database, so its files go last: if Storage fails, the transaction undoes the rest and
// the delete can be retried.
export async function deletePlanting(userId: string, plantingId: string) {
  return inTransaction(async (tx) => {
    await requirePlantingCapability(tx, {
      plantingId,
      userId,
      capability: "edit_planting",
      denied: "You do not have permission to delete this planting.",
    });
    const files = await listStoredFilesInFolder(tx, plantingFolder(plantingId), PHOTO_BUCKET);
    if (!(await removePlanting(tx, plantingId))) throw httpError(404, PLANTING_NOT_FOUND);
    await removeStoredFiles(
      tx,
      files.map((file) => file.id),
    );
    await removePhotoFiles(files.map((file) => file.storageObjectKey));
  });
}

type UnitCount = { unit: string; count: number };

function byUse(a: UnitCount, b: UnitCount) {
  return b.count - a.count || a.unit.localeCompare(b.unit);
}

// Merges spellings that differ only in case or surrounding spaces, by lowercase spelling. Each unit
// is shown the way it was written most often, since the most used spelling is seen first.
function groupUnits(rows: UnitCount[]) {
  const groups = new Map<string, UnitCount>();
  for (const { unit, count } of [...rows].sort(byUse)) {
    const spelling = unit.trim();
    const key = spelling.toLowerCase();
    const group = groups.get(key);
    if (group) group.count += count;
    else groups.set(key, { unit: spelling, count });
  }
  return groups;
}

function mostUsed(groups: Map<string, UnitCount>) {
  return [...groups.values()].sort(byUse).slice(0, UNIT_LIMIT);
}

// The units people have used for planting quantities, to suggest when adding one to this bed: those
// used in the bed's own garden, then those used in the owner's other gardens that the caller can
// see. Units from gardens the caller can't see never appear.
export async function listUnits(userId: string, bedId: string) {
  return inTransaction(async (tx) => {
    const { garden } = await requireBedCapability(tx, {
      bedId,
      userId,
      capability: "view",
      denied: "You do not have permission to see this garden bed.",
    });
    const otherGardenIds = (await findVisibleGardenIdsOfOwner(tx, userId, garden)).filter(
      (id) => id !== garden.id,
    );
    const here = groupUnits(await countUnitsInGardens(tx, [garden.id]));
    const elsewhere = groupUnits(await countUnitsInGardens(tx, otherGardenIds));
    for (const key of here.keys()) elsewhere.delete(key);
    return { thisGarden: mostUsed(here), elsewhere: mostUsed(elsewhere) };
  });
}
