import { httpError } from "../lib/httpError.js";
import { PHOTO_BUCKET, removePhotoFiles } from "../lib/photoStorage.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import {
  findBedAtPosition,
  findGardenBed,
  findGardenBedByQrIdentifier,
  insertGardenBed,
  isGridPositionConflict,
  listBedsInGarden,
  patchGardenBed,
  removeGardenBed,
  type GardenBedChanges,
} from "../repositories/gardenBedRepository.js";
import { findGarden } from "../repositories/gardenRepository.js";
import type { PageCursor } from "../repositories/keysetPage.js";
import { listStoredFilesInBed, removeStoredFiles } from "../repositories/storedFileRepository.js";
import { requireGardenCapability } from "./gardenAccess.js";

export type GardenBedPage = { limit: number; after?: PageCursor };

const BED_NOT_FOUND = "Garden bed not found.";
const CELL_TAKEN = "That spot already has a bed.";

// The cell a change moves a bed to, if it moves it: a row and a column given together.
function cellOf(changes: { gridRow?: number; gridColumn?: number }) {
  return changes.gridRow !== undefined && changes.gridColumn !== undefined
    ? { row: changes.gridRow, column: changes.gridColumn }
    : undefined;
}

// A bed in a cell must be inside the garden's grid and share the cell with no other bed. The caller
// has already been allowed to do this. The garden row is held until the transaction ends, so a
// resize can't take the cell away meanwhile (updateGarden takes the same row to resize it).
async function requireFreeCell(
  tx: Executor,
  gardenId: string,
  cell: { row: number; column: number },
  bedId?: string,
) {
  const garden = await findGarden(tx, gardenId, "share");
  if (!garden) throw httpError(404, "Garden not found.");
  if (cell.row > garden.gridRows || cell.column > garden.gridColumns) {
    throw httpError(
      400,
      `That spot is outside the garden's ${garden.gridRows} by ${garden.gridColumns} grid.`,
    );
  }
  const occupant = await findBedAtPosition(tx, garden.id, cell);
  if (occupant && occupant.id !== bedId) throw httpError(409, CELL_TAKEN);
}

// Two people can ask for the same empty cell at once, and only the database can settle that.
async function orCellTaken<T>(write: Promise<T>) {
  try {
    return await write;
  } catch (error) {
    if (isGridPositionConflict(error)) throw httpError(409, CELL_TAKEN);
    throw error;
  }
}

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
  input: { name: string; description?: string; gridRow: number; gridColumn: number },
) {
  return inTransaction(async (tx) => {
    const { capabilities } = await requireGardenCapability(tx, {
      gardenId,
      userId,
      capability: "create_bed",
      denied: "You do not have permission to add a bed to this garden.",
    });
    await requireFreeCell(tx, gardenId, { row: input.gridRow, column: input.gridColumn });
    const bed = await orCellTaken(
      insertGardenBed(tx, { gardenId, ...input, createdByUserId: userId }),
    );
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

export async function listGardenBeds(userId: string, gardenId: string, page: GardenBedPage) {
  return inTransaction(async (tx) => {
    await requireGardenCapability(tx, {
      gardenId,
      userId,
      capability: "view",
      denied: "You do not have permission to see this garden.",
    });
    return listBedsInGarden(tx, gardenId, page);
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
    const cell = cellOf(changes);
    if (cell) await requireFreeCell(tx, bed.gardenId, cell, bed.id);
    const updated = await orCellTaken(patchGardenBed(tx, bed.id, changes));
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
