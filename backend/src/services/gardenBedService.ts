import { httpError } from "../lib/httpError.js";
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
import type { PageCursor } from "../repositories/keysetPage.js";
import { requireGardenCapability } from "./gardenAccess.js";

export type GardenBedPage = { limit: number; after?: PageCursor };

const BED_NOT_FOUND = "Garden bed not found.";

// Finds a bed and checks the caller holds the capability on its garden. Anyone who can't see the
// garden is told the bed doesn't exist, the same answer as for a bed that doesn't.
async function requireBedCapability(
  tx: Executor,
  request: { bedId: string; userId: string; capability: string; denied: string },
) {
  const bed = await findGardenBed(tx, request.bedId);
  if (!bed) throw httpError(404, BED_NOT_FOUND);
  const { capabilities } = await requireGardenCapability(tx, {
    gardenId: bed.gardenId,
    userId: request.userId,
    capability: request.capability,
    denied: request.denied,
    notFound: BED_NOT_FOUND,
  });
  return { bed, capabilities };
}

export async function createGardenBed(
  userId: string,
  gardenId: string,
  input: { name: string; description?: string },
) {
  return inTransaction(async (tx) => {
    const { capabilities } = await requireGardenCapability(tx, {
      gardenId,
      userId,
      capability: "create_bed",
      denied: "You do not have permission to add a bed to this garden.",
    });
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
    if (!(await removeGardenBed(tx, bed.id))) throw httpError(404, BED_NOT_FOUND);
  });
}
