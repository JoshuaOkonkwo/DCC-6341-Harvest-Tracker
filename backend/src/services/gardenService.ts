import { httpError } from "../lib/httpError.js";
import { PHOTO_BUCKET, removePhotoFiles } from "../lib/photoStorage.js";
import { inTransaction } from "../repositories/executor.js";
import { findBedOutsideGrid } from "../repositories/gardenBedRepository.js";
import {
  findGarden,
  insertGarden,
  listGardensVisibleTo,
  patchGarden,
  removeGarden,
  type GardenChanges,
} from "../repositories/gardenRepository.js";
import type { PageCursor } from "../repositories/keysetPage.js";
import { findMembershipByUser } from "../repositories/organizationMemberRepository.js";
import { getCapabilityKeysByRole } from "../repositories/resourceRoleRepository.js";
import {
  listStoredFilesInGarden,
  removeStoredFiles,
} from "../repositories/storedFileRepository.js";
import { capabilitiesOnGarden, requireGardenCapability } from "./gardenAccess.js";
import { GARDEN_CAPABILITIES, onlyGardenCapabilities } from "./gardenCapabilities.js";
import { requireCapability } from "./organizationAccess.js";

// organizationId narrows the list to one organization's gardens.
export type GardenPage = { limit: number; after?: PageCursor; organizationId?: string };

// Creates a personal garden, or an organization garden when an organization is given. Creating one
// for an organization takes the create_garden capability. A garden starts private.
export async function createGarden(
  userId: string,
  input: {
    name: string;
    description?: string;
    organizationId?: string;
    isPublic?: boolean;
    gridRows?: number;
    gridColumns?: number;
  },
) {
  return inTransaction(async (tx) => {
    if (input.organizationId) {
      await requireCapability(tx, {
        organizationId: input.organizationId,
        userId,
        capability: "create_garden",
        denied: "Your role can't create gardens for this organization.",
      });
    }
    const created = await insertGarden(tx, {
      name: input.name,
      description: input.description,
      isPublic: input.isPublic,
      gridRows: input.gridRows,
      gridColumns: input.gridColumns,
      ownerUserId: input.organizationId ? undefined : userId,
      organizationId: input.organizationId,
      createdByUserId: userId,
    });
    return { ...created, capabilities: await capabilitiesOnGarden(tx, created, userId) };
  });
}

export async function getGarden(userId: string, gardenId: string) {
  return inTransaction(async (tx) => {
    const { garden, capabilities } = await requireGardenCapability(tx, {
      gardenId,
      userId,
      capability: "view",
      denied: "You do not have permission to see this garden.",
    });
    return { ...garden, capabilities };
  });
}

// Renames a garden, changes its description or whether it's public, or resizes its grid. Takes
// edit_garden. A garden can't shrink past a bed that sits in a cell it would lose: the person is
// told which bed to move or delete first.
export async function updateGarden(userId: string, gardenId: string, changes: GardenChanges) {
  return inTransaction(async (tx) => {
    const { capabilities } = await requireGardenCapability(tx, {
      gardenId,
      userId,
      capability: "edit_garden",
      denied: "You do not have permission to change this garden.",
    });
    // Only now, once the caller is known to be allowed, is the garden row held, so someone who may
    // not touch it can't make everyone else wait. A bed being placed takes the same row, so it
    // can't land in a cell this resize is taking away. The size is read again under the lock.
    const garden = await findGarden(tx, gardenId, "update");
    if (!garden) throw httpError(404, "Garden not found.");
    const rows = changes.gridRows ?? garden.gridRows;
    const columns = changes.gridColumns ?? garden.gridColumns;
    if (rows < garden.gridRows || columns < garden.gridColumns) {
      const outside = await findBedOutsideGrid(tx, garden.id, { rows, columns });
      if (outside) throw httpError(409, `Move or delete ${outside.name} first.`);
    }
    const updated = await patchGarden(tx, garden.id, changes);
    if (!updated) throw httpError(404, "Garden not found.");
    return { ...updated, capabilities };
  });
}

// Deletes a garden and everything under it: its beds, their plantings, and the plantings' photos.
// Takes edit_garden, as deleting a bed takes edit_bed.
export async function deleteGarden(userId: string, gardenId: string) {
  return inTransaction(async (tx) => {
    const { garden } = await requireGardenCapability(tx, {
      gardenId,
      userId,
      capability: "edit_garden",
      denied: "You do not have permission to delete this garden.",
    });
    const files = await listStoredFilesInGarden(tx, garden.id, PHOTO_BUCKET);
    if (!(await removeGarden(tx, garden.id))) throw httpError(404, "Garden not found.");
    await removeStoredFiles(
      tx,
      files.map((file) => file.id),
    );
    // Storage is outside the database, so deleting the garden can't remove the files by itself. This
    // goes last: if Storage fails, the transaction undoes the rest and the delete can be retried.
    await removePhotoFiles(files.map((file) => file.storageObjectKey));
  });
}

// The gardens the user can see, newest first. Narrowed to one organization, the caller must be an
// active member of it: everyone else is told it doesn't exist, so private organizations aren't
// revealed. A member whose role can't view gardens (a Student) gets an empty list.
export async function listGardens(userId: string, page: GardenPage) {
  return inTransaction(async (tx) => {
    if (page.organizationId) {
      const membership = await findMembershipByUser(tx, page.organizationId, userId);
      if (membership?.status !== "active") throw httpError(404, "Organization not found.");
    }
    const { items, next } = await listGardensVisibleTo(tx, userId, page);
    const roleIds = items.flatMap((item) => (item.roleId ? [item.roleId] : []));
    const keysByRole = await getCapabilityKeysByRole(tx, [...new Set(roleIds)]);

    return {
      items: items.map(({ roleId, isOrganizationOwner, ...item }) => ({
        ...item,
        capabilities:
          item.ownerUserId || isOrganizationOwner
            ? [...GARDEN_CAPABILITIES]
            : onlyGardenCapabilities(roleId ? (keysByRole.get(roleId) ?? []) : []),
      })),
      next,
    };
  });
}
