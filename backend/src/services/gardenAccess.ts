import { httpError } from "../lib/httpError.js";
import type { Executor } from "../repositories/executor.js";
import { findAccessOnGarden, findGarden } from "../repositories/gardenRepository.js";
import { getCapabilityKeysByRole } from "../repositories/resourceRoleRepository.js";
import { GARDEN_CAPABILITIES, onlyGardenCapabilities } from "./gardenCapabilities.js";

type GardenTarget = {
  id: string;
  ownerUserId: string | null;
  organizationId: string | null;
  isPublic: boolean;
};

// What a user may do on a garden. See the authorization rule in docs/data-model.md.
// - A personal garden: its owner can do everything. Nobody else can, including the managers of any
//   organization.
// - An organization garden: the organization's owner can do everything. A member has the garden
//   capabilities of the role they act as there (their own override, then their role's override, then
//   their role). A member whose role manages permissions also gets manage_permissions, so the app can
//   offer to change who can access the garden.
// - A public garden can also be viewed by anyone signed in.
export async function capabilitiesOnGarden(
  executor: Executor,
  target: GardenTarget,
  userId: string,
) {
  let capabilities: string[] = [];
  if (target.ownerUserId) {
    if (target.ownerUserId === userId) return [...GARDEN_CAPABILITIES];
  } else if (target.organizationId) {
    const access = await findAccessOnGarden(
      executor,
      { id: target.id, organizationId: target.organizationId },
      userId,
    );
    if (access?.isOrganizationOwner) return [...GARDEN_CAPABILITIES, "manage_permissions"];
    if (access) {
      const roleIds = [access.membershipRoleId, ...(access.roleId ? [access.roleId] : [])];
      const keysByRole = await getCapabilityKeysByRole(executor, roleIds);
      capabilities = access.roleId
        ? onlyGardenCapabilities(keysByRole.get(access.roleId) ?? [])
        : [];
      if (keysByRole.get(access.membershipRoleId)?.includes("manage_permissions")) {
        capabilities.push("manage_permissions");
      }
    }
  }
  if (target.isPublic && !capabilities.includes("view")) capabilities.unshift("view");
  return capabilities;
}

const GARDEN_NOT_FOUND = "Garden not found.";

// Finds a garden the user is allowed to see and checks they hold the capability on it. Anyone who
// can't view the garden is told it doesn't exist, the same answer as for a garden that doesn't, so
// private gardens aren't revealed. Someone who can see it but lacks the capability gets a 403.
export async function requireGardenCapability(
  executor: Executor,
  request: {
    gardenId: string;
    userId: string;
    capability: string;
    denied: string;
    // What to say when the garden can't be seen. Routes that name something inside a garden (a bed)
    // pass their own message, so the answer is the same whether or not it exists.
    notFound?: string;
  },
) {
  const notFound = request.notFound ?? GARDEN_NOT_FOUND;
  const found = await findGarden(executor, request.gardenId);
  if (!found) throw httpError(404, notFound);
  const capabilities = await capabilitiesOnGarden(executor, found, request.userId);
  if (!capabilities.includes("view")) throw httpError(404, notFound);
  if (!capabilities.includes(request.capability)) throw httpError(403, request.denied);
  return { garden: found, capabilities };
}
