import { httpError } from "../lib/httpError.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import {
  findGardenOrganizationId,
  listGardenPermissions,
  listGardenRoleOverrides,
  removeGardenPermission,
  removeGardenRoleOverride,
  setGardenPermission,
  setGardenRoleOverride,
} from "../repositories/gardenPermissionRepository.js";
import {
  findMembershipById,
  findOrganizationSettings,
} from "../repositories/organizationMemberRepository.js";
import { findRoleById, listBuiltInRoles } from "../repositories/resourceRoleRepository.js";
import {
  assignableRoleNames,
  outranks,
  requireAccessLevel,
  type OrganizationType,
} from "./membershipRoles.js";
import {
  requireCapability,
  requireCapabilityAndLock,
  type Caller,
  type CapabilityRequest,
} from "./organizationAccess.js";

const BELOW_YOU = "You can only change access for people and roles below yours.";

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
async function changeGardenAccess<T>(
  userId: string,
  gardenId: string,
  change: (context: {
    tx: Executor;
    organizationId: string;
    organizationType: OrganizationType;
    caller: Caller;
  }) => Promise<T>,
) {
  return inTransaction(async (tx) => {
    const request = await managePermissionsRequest(tx, userId, gardenId);
    const { organization, caller } = await requireCapabilityAndLock(tx, request);
    return change({
      tx,
      organizationId: request.organizationId,
      organizationType: organization.organizationType,
      caller,
    });
  });
}

// Only people below the caller can be given different access, and only to a level the caller holds.
async function requireMemberBelow(
  tx: Executor,
  organizationId: string,
  membershipId: string,
  caller: Caller,
) {
  const target = await findMembershipById(tx, organizationId, membershipId);
  if (!target || target.status !== "active") throw httpError(404, "Member not found.");
  const owner = (await findOrganizationSettings(tx, organizationId))?.ownerUserId;
  if (target.userId === owner || !outranks(caller, target.roleRank)) {
    throw httpError(403, BELOW_YOU);
  }
  return target;
}

export async function setGardenOverride(
  userId: string,
  gardenId: string,
  membershipId: string,
  roleId: string,
) {
  return changeGardenAccess(userId, gardenId, async ({ tx, organizationId, caller }) => {
    await requireMemberBelow(tx, organizationId, membershipId, caller);
    await requireAccessLevel(tx, roleId, caller);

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
  return changeGardenAccess(userId, gardenId, async ({ tx, organizationId, caller }) => {
    await requireMemberBelow(tx, organizationId, membershipId, caller);
    const removed = await removeGardenPermission(tx, organizationId, membershipId, gardenId);
    if (!removed) throw httpError(404, "Override not found.");
  });
}

// What each role of the organization gets on this garden, as the caller sees it. override is null
// when the role uses its organization-wide access there. canChange says whether the caller may set it.
export async function listGardenRoleAccess(userId: string, gardenId: string) {
  return inTransaction(async (tx) => {
    const request = await managePermissionsRequest(tx, userId, gardenId);
    const caller = await requireCapability(tx, request);
    const organization = await findOrganizationSettings(tx, request.organizationId);
    const allowed = organization ? assignableRoleNames(organization.organizationType) : [];
    const overrides = await listGardenRoleOverrides(tx, gardenId);
    const roles = (await listBuiltInRoles(tx))
      .filter((role) => allowed.includes(role.name))
      .sort((a, b) => b.rank - a.rank);
    return roles.map((role) => {
      const override = overrides.find((o) => o.roleId === role.id);
      return {
        roleId: role.id,
        roleName: role.name,
        override: override
          ? { accessRoleId: override.accessRoleId, accessRoleName: override.accessRoleName }
          : null,
        canChange: outranks(caller, role.rank),
      };
    });
  });
}

async function requireRoleBelow(
  tx: Executor,
  organizationType: OrganizationType,
  roleId: string,
  caller: Caller,
) {
  const role = await findRoleById(tx, roleId);
  if (
    !role ||
    role.organizationId !== null ||
    !assignableRoleNames(organizationType).includes(role.name)
  ) {
    throw httpError(404, "Role not found.");
  }
  if (!outranks(caller, role.rank)) throw httpError(403, BELOW_YOU);
  return role;
}

// Gives everyone holding a role different access on this garden. accessRoleId null means no access.
export async function setGardenRoleAccess(
  userId: string,
  gardenId: string,
  roleId: string,
  accessRoleId: string | null,
) {
  return changeGardenAccess(userId, gardenId, async ({ tx, organizationType, caller }) => {
    const role = await requireRoleBelow(tx, organizationType, roleId, caller);
    const access = accessRoleId ? await requireAccessLevel(tx, accessRoleId, caller) : null;
    await setGardenRoleOverride(tx, {
      gardenId,
      resourceRoleId: role.id,
      accessRoleId: access?.id ?? null,
    });
    return {
      roleId: role.id,
      roleName: role.name,
      override: { accessRoleId: access?.id ?? null, accessRoleName: access?.name ?? null },
      canChange: true,
    };
  });
}

export async function removeGardenRoleAccess(userId: string, gardenId: string, roleId: string) {
  return changeGardenAccess(userId, gardenId, async ({ tx, organizationType, caller }) => {
    await requireRoleBelow(tx, organizationType, roleId, caller);
    if (!(await removeGardenRoleOverride(tx, gardenId, roleId))) {
      throw httpError(404, "Override not found.");
    }
  });
}
