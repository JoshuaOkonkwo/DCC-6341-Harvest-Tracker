import { httpError } from "../lib/httpError.js";
import { PHOTO_BUCKET, removePhotoFiles } from "../lib/photoStorage.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import {
  insertGarden,
  listGardensVisibleTo,
  patchGarden,
  removeGarden,
  type GardenChanges,
} from "../repositories/gardenRepository.js";
import type { PageCursor } from "../repositories/keysetPage.js";
import { findMembershipByUser } from "../repositories/organizationMemberRepository.js";
import { findOrganizationName } from "../repositories/organizationRepository.js";
import { getCapabilityKeysByRole } from "../repositories/resourceRoleRepository.js";
import {
  listStoredFilesInGarden,
  removeStoredFiles,
} from "../repositories/storedFileRepository.js";
import { capabilitiesOnGarden, requireGardenCapability } from "./gardenAccess.js";
import { GARDEN_CAPABILITIES, onlyGardenCapabilities } from "./gardenCapabilities.js";
import { requireCapability } from "./organizationAccess.js";
import { requireRoomForGarden } from "./limits.js";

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
    color?: string;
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
    await requireRoomForGarden(
      tx,
      input.organizationId ? { organizationId: input.organizationId } : { userId },
    );
    const created = await insertGarden(tx, {
      name: input.name,
      description: input.description,
      isPublic: input.isPublic,
      color: input.color,
      ownerUserId: input.organizationId ? undefined : userId,
      organizationId: input.organizationId,
      createdByUserId: userId,
    });
    return {
      ...created,
      organizationName: await organizationNameFor(tx, created, userId),
      capabilities: await capabilitiesOnGarden(tx, created, userId),
    };
  });
}

// The name of the organization a garden belongs to, for its active members only. Anyone else (who
// can only be seeing a public garden by its link) gets null, so a private organization isn't
// revealed. Null for a personal garden too.
async function organizationNameFor(
  tx: Executor,
  garden: { organizationId: string | null },
  userId: string,
) {
  if (!garden.organizationId) return null;
  const membership = await findMembershipByUser(tx, garden.organizationId, userId);
  if (membership?.status !== "active") return null;
  return (await findOrganizationName(tx, garden.organizationId)) ?? null;
}

export async function getGarden(userId: string, gardenId: string) {
  return inTransaction(async (tx) => {
    const { garden, capabilities } = await requireGardenCapability(tx, {
      gardenId,
      userId,
      capability: "view",
      denied: "You do not have permission to see this garden.",
    });
    return {
      ...garden,
      organizationName: await organizationNameFor(tx, garden, userId),
      capabilities,
    };
  });
}

// Renames a garden, or changes its description, colour, or whether it's public. Takes edit_garden.
export async function updateGarden(userId: string, gardenId: string, changes: GardenChanges) {
  return inTransaction(async (tx) => {
    const { capabilities } = await requireGardenCapability(tx, {
      gardenId,
      userId,
      capability: "edit_garden",
      denied: "You do not have permission to change this garden.",
    });
    const updated = await patchGarden(tx, gardenId, changes);
    if (!updated) throw httpError(404, "Garden not found.");
    return {
      ...updated,
      organizationName: await organizationNameFor(tx, updated, userId),
      capabilities,
    };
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
    const objectKeys = await removeGardenRecords(tx, garden.id);
    // Storage is outside the database, so deleting the garden can't remove the files by itself. This
    // goes last: if Storage fails, the transaction undoes the rest and the delete can be retried.
    await removePhotoFiles(objectKeys);
  });
}

// Deletes a garden's rows and its stored-file records, and returns the Storage keys of its files for
// the caller to remove once the rest of its work is done. Checks no permission: callers do.
export async function removeGardenRecords(tx: Executor, gardenId: string) {
  const files = await listStoredFilesInGarden(tx, gardenId, PHOTO_BUCKET);
  if (!(await removeGarden(tx, gardenId))) throw httpError(404, "Garden not found.");
  await removeStoredFiles(
    tx,
    files.map((file) => file.id),
  );
  return files.map((file) => file.storageObjectKey);
}

// The gardens the user can see, newest first. Narrowed to one organization, the caller must be an
// active member of it: everyone else is told it doesn't exist, so private organizations aren't
// revealed. Gardens their role can't see there, such as through a "no access" override, are left out.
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
