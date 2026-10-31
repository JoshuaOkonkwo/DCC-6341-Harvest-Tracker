import { httpError } from "../lib/httpError.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import {
  findGardenOrganizationId,
  listGardenPermissions,
  removeGardenPermission,
  setGardenPermission,
} from "../repositories/gardenPermissionRepository.js";
import { findMembershipById } from "../repositories/organizationMemberRepository.js";
import {
  requireCapability,
  requireCapabilityAndLock,
  type CapabilityRequest,
} from "./organizationAccess.js";

// Personal gardens, and gardens that don't exist, are both reported as missing: a personal garden is
// only ever visible to its owner, so nobody else can manage access to it. Anyone who isn't an active
// member of the owning organization is told the same.
async function managePermissionsRequest(
  tx: Executor,
  userId: string,
  gardenId: string,
): Promise<CapabilityRequest> {
  const organizationId = await findGardenOrganizationId(tx, gardenId);
  if (!organizationId) throw httpError(404, "Garden not found.");
  return {
    organizationId,
    userId,
    capability: "manage_permissions",
    denied: "Only members who manage permissions can change who can access a garden.",
    notFound: "Garden not found.",
  };
}

export async function listGardenOverrides(userId: string, gardenId: string) {
  return inTransaction(async (tx) => {
    const request = await managePermissionsRequest(tx, userId, gardenId);
    await requireCapability(tx, request);
    return listGardenPermissions(tx, request.organizationId, gardenId);
  });
}

// The organization is locked so an override can't be added for a member while they are being
// removed, which would leave an exception behind that comes back if they rejoin.
async function changeGardenOverrides<T>(
  userId: string,
  gardenId: string,
  change: (context: { tx: Executor; organizationId: string }) => Promise<T>,
) {
  return inTransaction(async (tx) => {
    const request = await managePermissionsRequest(tx, userId, gardenId);
    await requireCapabilityAndLock(tx, request);
    return change({ tx, organizationId: request.organizationId });
  });
}

export async function setGardenOverride(
  userId: string,
  gardenId: string,
  membershipId: string,
  roleId: string,
) {
  return changeGardenOverrides(userId, gardenId, async ({ tx, organizationId }) => {
    const target = await findMembershipById(tx, organizationId, membershipId);
    if (!target || target.status !== "active") throw httpError(404, "Member not found.");

    const written = await setGardenPermission(tx, organizationId, {
      organizationMembershipId: membershipId,
      gardenId,
      resourceRoleId: roleId,
    });
    if (!written) throw httpError(400, "Choose a valid role for the member.");

    const overrides = await listGardenPermissions(tx, organizationId, gardenId);
    const override = overrides.find((o) => o.membershipId === membershipId);
    if (!override) throw new Error("Failed to read back the garden override");
    return override;
  });
}

export async function removeGardenOverride(userId: string, gardenId: string, membershipId: string) {
  return changeGardenOverrides(userId, gardenId, async ({ tx, organizationId }) => {
    const removed = await removeGardenPermission(tx, organizationId, membershipId, gardenId);
    if (!removed) throw httpError(404, "Override not found.");
  });
}
