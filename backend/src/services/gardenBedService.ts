import { httpError } from "../lib/httpError.js";
import { PHOTO_BUCKET, removePhotoFiles } from "../lib/photoStorage.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import {
  findGardenBed,
  findGardenBedByQrIdentifier,
  insertGardenBed,
  listBedsInGarden,
  patchGardenBed,
  removeGardenBed,
  type GardenBedChanges,
} from "../repositories/gardenBedRepository.js";
import { findPlantingOutsideGrid, listPlantedCells } from "../repositories/plantingRepository.js";
import type { PageCursor } from "../repositories/keysetPage.js";
import { listStoredFilesInBed, removeStoredFiles } from "../repositories/storedFileRepository.js";
import { requireGardenCapability } from "./gardenAccess.js";
import { requireRoomForBed } from "./limits.js";

export type GardenBedPage = { limit: number; after?: PageCursor };

const BED_NOT_FOUND = "Garden bed not found.";

// Finds a bed and checks the caller holds the capability on its garden. Anyone who can't see the
// garden is told the bed doesn't exist, the same answer as for a bed that doesn't. Plantings use it
// too, since they are created and listed through their bed.
export async function requireBedCapability(
  tx: Executor,
  request: { bedId: string; userId: string; capability: string; denied: string },
) {
  const bed = await findGardenBed(tx, request.bedId);
  if (!bed) throw httpError(404, BED_NOT_FOUND);
  const { garden, capabilities } = await requireGardenCapability(tx, {
    gardenId: bed.gardenId,
    userId: request.userId,
    capability: request.capability,
    denied: request.denied,
    notFound: BED_NOT_FOUND,
  });
  return { bed, garden, capabilities };
}

export async function createGardenBed(
  userId: string,
  gardenId: string,
  input: { name: string; description?: string; gridRows: number; gridColumns: number },
) {
  return inTransaction(async (tx) => {
    const { capabilities } = await requireGardenCapability(tx, {
      gardenId,
      userId,
      capability: "create_bed",
      denied: "You do not have permission to add a bed to this garden.",
    });
    await requireRoomForBed(tx, gardenId);
    const bed = await insertGardenBed(tx, { gardenId, ...input, createdByUserId: userId });
    return { ...bed, capabilities };
  });
}

export async function getGardenBed(userId: string, bedId: string) {
  return inTransaction(async (tx) => {
    const { bed, capabilities } = await requireBedCapability(tx, {
      bedId,
      userId,
      capability: "view",
      denied: "You do not have permission to see this garden bed.",
    });
    return { ...bed, capabilities };
  });
}

// The bed a QR code names. A code gives no extra access: it takes the same view capability as
// opening the bed by id, and someone without it can't tell the code belongs to a bed.
export async function getGardenBedByQrIdentifier(userId: string, qrIdentifier: string) {
  return inTransaction(async (tx) => {
    const bed = await findGardenBedByQrIdentifier(tx, qrIdentifier);
    if (!bed) throw httpError(404, BED_NOT_FOUND);
    const { capabilities } = await requireGardenCapability(tx, {
      gardenId: bed.gardenId,
      userId,
      capability: "view",
      denied: "You do not have permission to see this garden bed.",
      notFound: BED_NOT_FOUND,
    });
    return { ...bed, capabilities };
  });
}

// A garden's beds, each with the cells its unfinished plantings hold (plantedCells).
export async function listGardenBeds(userId: string, gardenId: string, page: GardenBedPage) {
  return inTransaction(async (tx) => {
    await requireGardenCapability(tx, {
      gardenId,
      userId,
      capability: "view",
      denied: "You do not have permission to see this garden.",
    });
    const { items, next } = await listBedsInGarden(tx, gardenId, page);
    const cells = await listPlantedCells(
      tx,
      items.map((bed) => bed.id),
    );
    return {
      items: items.map((bed) => ({
        ...bed,
        plantedCells: cells
          .filter((cell) => cell.gardenBedId === bed.id)
          .map(({ gridRow, gridColumn }) => ({ gridRow, gridColumn })),
      })),
      next,
    };
  });
}

export async function updateGardenBed(userId: string, bedId: string, changes: GardenBedChanges) {
  return inTransaction(async (tx) => {
    const { bed, capabilities } = await requireBedCapability(tx, {
      bedId,
      userId,
      capability: "edit_bed",
      denied: "You do not have permission to update this garden bed.",
    });
    if (changes.gridRows !== undefined || changes.gridColumns !== undefined) {
      // Held until the change is written, so a planting can't land in a cell this resize removes.
      // The size is read again under the lock.
      const locked = await findGardenBed(tx, bed.id, "update");
      if (!locked) throw httpError(404, BED_NOT_FOUND);
      const rows = changes.gridRows ?? locked.gridRows;
      const columns = changes.gridColumns ?? locked.gridColumns;
      if (rows < locked.gridRows || columns < locked.gridColumns) {
        const outside = await findPlantingOutsideGrid(tx, bed.id, { rows, columns });
        if (outside) throw httpError(409, `Move or delete ${outside.cropName} first.`);
      }
    }
    const updated = await patchGardenBed(tx, bed.id, changes);
    if (!updated) throw httpError(404, BED_NOT_FOUND);
    return { ...updated, capabilities };
  });
}

export async function deleteGardenBed(userId: string, bedId: string) {
  return inTransaction(async (tx) => {
    const { bed } = await requireBedCapability(tx, {
      bedId,
      userId,
      capability: "edit_bed",
      denied: "You do not have permission to delete this garden bed.",
    });
    const files = await listStoredFilesInBed(tx, bed.id, PHOTO_BUCKET);
    if (!(await removeGardenBed(tx, bed.id))) throw httpError(404, BED_NOT_FOUND);
    await removeStoredFiles(
      tx,
      files.map((file) => file.id),
    );
    // Storage is outside the database, so deleting the bed can't remove the files by itself. This
    // goes last: if Storage fails, the transaction undoes the rest and the delete can be retried.
    await removePhotoFiles(files.map((file) => file.storageObjectKey));
  });
}
