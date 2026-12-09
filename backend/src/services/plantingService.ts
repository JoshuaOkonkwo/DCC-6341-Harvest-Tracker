import type { CropCategory, PlantingMethod } from "../lib/growthStages.js";
import { httpError } from "../lib/httpError.js";
import { PHOTO_BUCKET, plantingFolder, removePhotoFiles } from "../lib/photoStorage.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import { findVisibleGardenIdsOfOwner } from "../repositories/gardenRepository.js";
import type { PageCursor } from "../repositories/keysetPage.js";
import { findGardenBed } from "../repositories/gardenBedRepository.js";
import {
  countUnitsInGardens,
  findPlantingAtCell,
  findPlantingWithGarden,
  insertPlanting,
  isPlantingCellConflict,
  listPlantingsInBed,
  listUnfinishedPlantingsInBed,
  patchPlanting,
  placePlantings,
  removePlanting,
  type PlantingChanges,
} from "../repositories/plantingRepository.js";
import {
  listStoredFilesInFolder,
  removeStoredFiles,
} from "../repositories/storedFileRepository.js";
import { requireGardenCapability } from "./gardenAccess.js";
import { requireBedCapability } from "./gardenBedService.js";
import {
  followHarvests,
  followPlantingChange,
  reachPlanted,
  requireStagesAllow,
} from "./plantingStages.js";
import { requireRoomForPlanting } from "./limits.js";

export type PlantingPage = { limit: number; after?: PageCursor };

// What a request to create a planting carries, after validation. plantedAt is an ISO date-time.
// gridRow and gridColumn are its cell in the bed's grid.
export type PlantingInput = {
  cropName: string;
  variety?: string | null;
  cropCategory: CropCategory;
  plantingMethod: PlantingMethod;
  plantedAt: string;
  initialQuantity: string;
  initialQuantityUnit: string;
  notes?: string | null;
  gridRow: number;
  gridColumn: number;
};

// status "completed" finishes the planting, which frees its cell; "active" reopens it. A crop
// category or planting method that rules out a stage the planting reached is refused.
export type PlantingUpdate = Partial<PlantingInput> & { status?: "active" | "completed" };

const PLANTING_NOT_FOUND = "Planting not found.";
const CELL_TAKEN = "That spot already has a planting.";

// The most plantings a bed's grid can hold: 13 by 13.
export const MAX_MOVES = 169;

// An unfinished planting's cell must be inside the bed's grid and not hold another unfinished
// planting. The bed row is held until the transaction ends, so a resize can't take the cell away
// meanwhile (a resize takes the same row).
async function requireFreeCell(
  tx: Executor,
  bedId: string,
  cell: { row: number; column: number },
  plantingId?: string,
) {
  const bed = await findGardenBed(tx, bedId, "share");
  if (!bed) throw httpError(404, "Garden bed not found.");
  if (cell.row > bed.gridRows || cell.column > bed.gridColumns) {
    throw httpError(
      400,
      `That spot is outside the bed's ${bed.gridRows} by ${bed.gridColumns} grid.`,
    );
  }
  const occupant = await findPlantingAtCell(tx, bedId, cell);
  if (occupant && occupant.id !== plantingId) throw httpError(409, CELL_TAKEN);
}

// Two people can ask for the same empty cell at once, and only the database can settle that.
async function orCellTaken<T>(write: Promise<T>) {
  try {
    return await write;
  } catch (error) {
    if (isPlantingCellConflict(error)) throw httpError(409, CELL_TAKEN);
    throw error;
  }
}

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

// Turns a change of status into the fields the database keeps: a completed planting has the time it
// ended, and an active one has none.
function withStatusFields(changes: PlantingChanges, current: { status: string }): PlantingChanges {
  if (changes.status === undefined || changes.status === current.status) {
    const { status: _status, ...rest } = changes;
    return rest;
  }
  return { ...changes, endedAt: changes.status === "completed" ? new Date() : null };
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

// The person who adds it is recorded with it. It has reached the planted stage.
export async function createPlanting(userId: string, bedId: string, input: PlantingInput) {
  return inTransaction(async (tx) => {
    const { capabilities } = await requireBedCapability(tx, {
      bedId,
      userId,
      capability: "create_planting",
      denied: "You do not have permission to add plantings to this garden bed.",
    });
    await requireRoomForPlanting(tx, bedId);
    await requireFreeCell(tx, bedId, { row: input.gridRow, column: input.gridColumn });
    const created = await orCellTaken(
      insertPlanting(tx, {
        ...input,
        plantedAt: new Date(input.plantedAt),
        gardenBedId: bedId,
        createdByUserId: userId,
      }),
    );
    await reachPlanted(tx, created, userId);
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
    const { planting, capabilities } = await requirePlantingCapability(tx, {
      plantingId,
      userId,
      capability: "edit_planting",
      denied: "You do not have permission to change this planting.",
    });
    const changes = withStatusFields(toChanges(update), planting);
    if (Object.keys(changes).length === 0) return { ...planting, capabilities };
    await requireStagesAllow(tx, planting, changes);
    const unfinished = (changes.status ?? planting.status) !== "completed";
    const moving = update.gridRow !== undefined;
    if (moving && !unfinished) {
      throw httpError(409, "Reopen the planting before moving it.");
    }
    // An unfinished planting needs its cell to itself: after a move, or when it is reopened.
    if (unfinished && (moving || planting.status === "completed")) {
      await requireFreeCell(
        tx,
        planting.gardenBedId,
        {
          row: update.gridRow ?? planting.gridRow,
          column: update.gridColumn ?? planting.gridColumn,
        },
        planting.id,
      );
    }
    const updated = await orCellTaken(patchPlanting(tx, plantingId, changes));
    if (!updated) throw httpError(404, PLANTING_NOT_FOUND);
    // Its stages follow it: planted moves with its date, and finishing or reopening it reaches or
    // removes crop_completed. A new crop type can add or take away continued_harvest.
    await followPlantingChange(tx, updated, changes, userId);
    if (changes.cropCategory !== undefined) await followHarvests(tx, plantingId);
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

export type PlantingPosition = { plantingId: string; gridRow: number; gridColumn: number };

// Moves unfinished plantings atomically, only if the whole arrangement still matches the snapshot
// the person started from. The bed lock blocks new plantings and moves; the planting locks also
// block finishing and deleting them until the check and writes have completed.
export async function movePlantings(
  userId: string,
  bedId: string,
  moves: PlantingPosition[],
  expectedPositions: PlantingPosition[],
) {
  return inTransaction(async (tx) => {
    await requireBedCapability(tx, {
      bedId,
      userId,
      capability: "edit_planting",
      denied: "You do not have permission to move plantings in this garden bed.",
    });
    const bed = await findGardenBed(tx, bedId, "update");
    if (!bed) throw httpError(404, "Garden bed not found.");

    const plantings = await listUnfinishedPlantingsInBed(tx, bedId, true);
    const cells = new Map(plantings.map((p) => [p.id, { row: p.gridRow, column: p.gridColumn }]));
    if (
      expectedPositions.length !== cells.size ||
      expectedPositions.some((p) => {
        const current = cells.get(p.plantingId);
        return current?.row !== p.gridRow || current?.column !== p.gridColumn;
      })
    ) {
      throw httpError(409, "This bed changed while you were arranging it. Reload and try again.");
    }
    for (const move of moves) {
      if (!cells.has(move.plantingId)) {
        throw httpError(
          409,
          "One of these plantings is no longer in this bed, or has finished. Reload and try again.",
        );
      }
      if (move.gridRow > bed.gridRows || move.gridColumn > bed.gridColumns) {
        throw httpError(
          400,
          `That spot is outside the bed's ${bed.gridRows} by ${bed.gridColumns} grid.`,
        );
      }
      cells.set(move.plantingId, { row: move.gridRow, column: move.gridColumn });
    }
    const taken = new Set<string>();
    for (const cell of cells.values()) {
      const key = `${cell.row}-${cell.column}`;
      if (taken.has(key)) {
        throw httpError(409, "Two plantings would share a spot. Reload and try again.");
      }
      taken.add(key);
    }

    await placePlantings(
      tx,
      moves.map((m) => ({ plantingId: m.plantingId, row: m.gridRow, column: m.gridColumn })),
    );
    return listUnfinishedPlantingsInBed(tx, bedId);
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
