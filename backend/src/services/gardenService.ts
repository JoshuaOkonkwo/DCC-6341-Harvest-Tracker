import { inTransaction } from "../repositories/executor.js";
import { insertGarden, listGardensVisibleTo } from "../repositories/gardenRepository.js";
import type { PageCursor } from "../repositories/keysetPage.js";
import { getCapabilityKeysByRole } from "../repositories/resourceRoleRepository.js";
import { capabilitiesOnGarden, requireGardenCapability } from "./gardenAccess.js";
import { GARDEN_CAPABILITIES, onlyGardenCapabilities } from "./gardenCapabilities.js";
import { requireCapability } from "./organizationAccess.js";

export type GardenPage = { limit: number; after?: PageCursor };

// Creates a personal garden, or an organization garden when an organization is given. Creating one
// for an organization takes the manage_members capability.
export async function createGarden(
  userId: string,
  input: { name: string; description?: string; organizationId?: string },
) {
  return inTransaction(async (tx) => {
    if (input.organizationId) {
      await requireCapability(tx, {
        organizationId: input.organizationId,
        userId,
        capability: "manage_members",
        denied: "Only members who manage the organization can create its gardens.",
      });
    }
    const created = await insertGarden(tx, {
      name: input.name,
      description: input.description,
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

export async function listGardens(userId: string, page: GardenPage) {
  return inTransaction(async (tx) => {
    const { items, next } = await listGardensVisibleTo(tx, userId, page);
    const roleIds = items.flatMap((item) => (item.roleId ? [item.roleId] : []));
    const keysByRole = await getCapabilityKeysByRole(tx, [...new Set(roleIds)]);

    return {
      items: items.map(({ roleId, ...item }) => ({
        ...item,
        capabilities: roleId
          ? onlyGardenCapabilities(keysByRole.get(roleId) ?? [])
          : [...GARDEN_CAPABILITIES],
      })),
      next,
    };
  });
}
