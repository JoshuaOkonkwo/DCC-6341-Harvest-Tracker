import { httpError } from "../lib/httpError.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import { deleteGardenPermissionsForMembership } from "../repositories/gardenPermissionRepository.js";
import {
  countActiveMembersWithCapability,
  countMembershipsTowardLimit,
  findMembershipById,
  findMembershipOrganizationId,
  listMembers,
  updateMembershipRole,
  updateMembershipStatus,
  type LockedOrganization,
  type Membership,
} from "../repositories/organizationMemberRepository.js";
import type { PageCursor } from "../repositories/keysetPage.js";
import { requireAssignableRole } from "./membershipRoles.js";
import {
  requireCapability,
  requireCapabilityAndLock,
  roleHasCapability,
  type CapabilityRequest,
} from "./organizationAccess.js";

export type MemberPage = { limit: number; after?: PageCursor; status?: "removed" };

const MANAGE_MEMBERS_DENIED = "Only members who manage the organization can change its members.";

export async function listOrganizationMembers(
  userId: string,
  organizationId: string,
  page: MemberPage,
) {
  return inTransaction(async (tx) => {
    await requireCapability(tx, {
      organizationId,
      userId,
      capability: "manage_members",
      denied: "Only members who manage the organization can see its members.",
    });
    return listMembers(tx, organizationId, page);
  });
}

// Runs a change to one membership with everything it depends on settled first: the caller is
// checked and the organization locked so concurrent changes can't race each other, and the target
// is found inside the caller's own organization. Someone with no business here is told the
// membership doesn't exist, whether or not it does.
async function changeMembership<T>(
  userId: string,
  membershipId: string,
  change: (context: {
    tx: Executor;
    organization: LockedOrganization;
    target: Membership;
  }) => Promise<T>,
) {
  return inTransaction(async (tx) => {
    const organizationId = await findMembershipOrganizationId(tx, membershipId);
    if (!organizationId) throw httpError(404, "Member not found.");

    const request: CapabilityRequest = {
      organizationId,
      userId,
      capability: "manage_members",
      denied: MANAGE_MEMBERS_DENIED,
      notFound: "Member not found.",
    };
    const { organization } = await requireCapabilityAndLock(tx, request);

    const target = await findMembershipById(tx, organizationId, membershipId);
    if (!target) throw httpError(404, "Member not found.");
    return change({ tx, organization, target });
  });
}

// An organization must always keep at least one active member who can manage members.
async function requireAnotherManager(
  tx: Executor,
  organizationId: string,
  targetMembershipId: string,
) {
  const others = await countActiveMembersWithCapability(tx, organizationId, "manage_members", {
    excluding: targetMembershipId,
  });
  if (others === 0) throw httpError(409, "An organization needs at least one manager.");
}

async function readMembership(tx: Executor, organizationId: string, membershipId: string) {
  const membership = await findMembershipById(tx, organizationId, membershipId);
  if (!membership) throw httpError(404, "Member not found.");
  return membership;
}

export async function changeMemberRole(userId: string, membershipId: string, roleId: string) {
  return changeMembership(userId, membershipId, async ({ tx, organization, target }) => {
    if (target.status === "removed") {
      throw httpError(409, "That member has been removed. Reinstate them to change their role.");
    }
    const role = await requireAssignableRole(tx, organization.organizationType, roleId);

    if (target.status === "active") {
      const hadManageMembers = await roleHasCapability(tx, target.roleId, "manage_members");
      const keepsManageMembers = await roleHasCapability(tx, role.id, "manage_members");
      if (hadManageMembers && !keepsManageMembers) {
        await requireAnotherManager(tx, organization.id, target.id);
      }
    }

    await updateMembershipRole(tx, organization.id, target.id, role.id);
    return readMembership(tx, organization.id, target.id);
  });
}

export async function removeMember(userId: string, membershipId: string) {
  return changeMembership(userId, membershipId, async ({ tx, organization, target }) => {
    if (target.status === "removed") {
      throw httpError(409, "That member has already been removed.");
    }
    if (target.status === "active") {
      if (await roleHasCapability(tx, target.roleId, "manage_members")) {
        await requireAnotherManager(tx, organization.id, target.id);
      }
    }

    await updateMembershipStatus(tx, organization.id, target.id, "removed");
    // Otherwise an old exception would come back if the member is reinstated or joins again.
    await deleteGardenPermissionsForMembership(tx, target.id);
    return readMembership(tx, organization.id, target.id);
  });
}

export async function reinstateMember(userId: string, membershipId: string) {
  return changeMembership(userId, membershipId, async ({ tx, organization, target }) => {
    if (target.status !== "removed") {
      throw httpError(409, "Only a removed member can be reinstated.");
    }
    if (organization.memberLimit !== null) {
      const occupiedSeats = await countMembershipsTowardLimit(tx, organization.id);
      if (occupiedSeats >= organization.memberLimit) {
        throw httpError(409, "The organization has reached its member limit.");
      }
    }

    await updateMembershipStatus(tx, organization.id, target.id, "active");
    return readMembership(tx, organization.id, target.id);
  });
}
