import { httpError } from "../lib/httpError.js";
import type { Executor } from "../repositories/executor.js";
import { findGarden, findRoleOnGarden } from "../repositories/gardenRepository.js";
import { isActiveManagerOrEducator } from "../repositories/organizationMemberRepository.js";
import { getRoleCapabilityKeys } from "../repositories/resourceRoleRepository.js";
import { GARDEN_CAPABILITIES, onlyGardenCapabilities } from "./gardenCapabilities.js";

type GardenOwnership = { id: string; ownerUserId: string | null; organizationId: string | null };

// What a user may do on a garden. The owner of a personal garden has full control, and nobody else
// has anything on it, including the managers of any organization. On an organization garden it is
// the capabilities of the user's role, or of their override for that garden. See the authorization
// rule in docs/data-model.md.
export async function capabilitiesOnGarden(
  executor: Executor,
  target: GardenOwnership,
  userId: string,
) {
  if (target.ownerUserId) return target.ownerUserId === userId ? [...GARDEN_CAPABILITIES] : [];
  if (!target.organizationId) return [];
  const roleId = await findRoleOnGarden(
    executor,
    { id: target.id, organizationId: target.organizationId },
    userId,
  );
  if (!roleId) return [];
  return onlyGardenCapabilities(await getRoleCapabilityKeys(executor, roleId));
}

// Who may edit or delete a garden itself, as opposed to using what is in it: the owner of a personal
// garden, or an active Manager or Educator of the garden's organization. This goes by the role in
// the organization, so a garden override doesn't change it.
export async function canManageGarden(executor: Executor, target: GardenOwnership, userId: string) {
  if (target.ownerUserId) return target.ownerUserId === userId;
  if (!target.organizationId) return false;
  return isActiveManagerOrEducator(executor, target.organizationId, userId);
}

const GARDEN_NOT_FOUND = "Garden not found.";

// Finds a garden the user may edit or delete (see canManageGarden). Anyone who can't view the garden
// is told it doesn't exist, the same answer as for a garden that doesn't, so private gardens aren't
// revealed. Someone who can see it but may not manage it gets a 403. A manager's access follows
// their role, so one whose garden override takes away `view` can still manage a garden they can no
// longer open.
export async function requireGardenManager(
  executor: Executor,
  request: { gardenId: string; userId: string; denied: string },
) {
  const found = await findGarden(executor, request.gardenId);
  if (!found) throw httpError(404, GARDEN_NOT_FOUND);
  const capabilities = await capabilitiesOnGarden(executor, found, request.userId);
  if (await canManageGarden(executor, found, request.userId)) {
    return { garden: found, capabilities };
  }
  if (!capabilities.includes("view")) throw httpError(404, GARDEN_NOT_FOUND);
  throw httpError(403, request.denied);
}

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
