import { httpError } from "../lib/httpError.js";
import { LIMIT_MESSAGES } from "../lib/limits.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import { deleteClassroomMembershipsForMember } from "../repositories/classroomRepository.js";
import { deleteGardenPermissionsForMembership } from "../repositories/gardenPermissionRepository.js";
import {
  countMembershipsTowardLimit,
  findMembershipById,
  findMembershipOrganizationId,
  findOrganizationSettings,
  isAccountDeleted,
  listMembers,
  lockOrganization,
  setOrganizationOwner,
  updateMembershipRole,
  updateMembershipStatus,
  type LockedOrganization,
  type Membership,
} from "../repositories/organizationMemberRepository.js";
import { findBuiltInRole } from "../repositories/resourceRoleRepository.js";
import type { PageCursor } from "../repositories/keysetPage.js";
import { requireRoomToJoinOrganization, requireRoomToOwnOrganization } from "./limits.js";
import { outranks, requireAssignableRole, TOP_ROLE_NAME } from "./membershipRoles.js";
import {
  organizationAccessOf,
  requireCapability,
  requireCapabilityAndLock,
  type Caller,
  type CapabilityRequest,
} from "./organizationAccess.js";

export type MemberPage = { limit: number; after?: PageCursor; status?: "removed" };

const MANAGE_MEMBERS_DENIED = "Only members who manage the organization can change its members.";
const BELOW_YOU = "You can only change people whose role is below yours.";

// Members as the caller sees them: who the owner is, and whether the caller may change each one, so
// the app can leave out actions it would refuse.
export async function listOrganizationMembers(
  userId: string,
  organizationId: string,
  page: MemberPage,
) {
  return inTransaction(async (tx) => {
    const caller = await requireCapability(tx, {
      organizationId,
      userId,
      capability: "manage_members",
      denied: "Only members who manage the organization can see its members.",
    });
    const ownerUserId = (await findOrganizationSettings(tx, organizationId))?.ownerUserId;
    const { items, next } = await listMembers(tx, organizationId, page);
    return {
      items: items.map(({ roleRank, ...member }) => {
        const isOwner = member.userId === ownerUserId;
        return {
          ...member,
          isOwner,
          canChange: !isOwner && member.userId !== userId && outranks(caller, roleRank),
        };
      }),
      next,
    };
  });
}

// Runs a change to one membership with everything it depends on settled first: the caller is
// checked and the organization locked so concurrent changes can't race each other, and the target
// is found inside the caller's own organization. Someone with no business here is told the
// membership doesn't exist, whether or not it does. The owner, and the caller themselves, can't be
// changed this way, and only people below the caller can.
async function changeMembership<T>(
  userId: string,
  membershipId: string,
  change: (context: {
    tx: Executor;
    organization: LockedOrganization;
    caller: Caller;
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
    const { organization, caller } = await requireCapabilityAndLock(tx, request);

    const target = await findMembershipById(tx, organizationId, membershipId);
    if (!target) throw httpError(404, "Member not found.");
    if (target.userId === organization.ownerUserId) {
      throw httpError(403, "The owner can't be changed or removed.");
    }
    if (target.userId === userId) {
      throw httpError(
        403,
        "You can't change your own membership. To leave, use Leave organization.",
      );
    }
    return change({ tx, organization, caller, target });
  });
}

async function readMembership(tx: Executor, organizationId: string, membershipId: string) {
  const membership = await findMembershipById(tx, organizationId, membershipId);
  if (!membership) throw httpError(404, "Member not found.");
  return membership;
}

export async function changeMemberRole(userId: string, membershipId: string, roleId: string) {
  return changeMembership(userId, membershipId, async ({ tx, organization, caller, target }) => {
    if (target.status === "removed") {
      throw httpError(409, "That member has been removed. Reinstate them to change their role.");
    }
    if (!outranks(caller, target.roleRank)) throw httpError(403, BELOW_YOU);
    const role = await requireAssignableRole(tx, roleId, caller);
    await updateMembershipRole(tx, organization.id, target.id, role.id);
    return readMembership(tx, organization.id, target.id);
  });
}

export async function removeMember(userId: string, membershipId: string) {
  return changeMembership(userId, membershipId, async ({ tx, organization, caller, target }) => {
    if (target.status === "removed") {
      throw httpError(409, "That member has already been removed.");
    }
    if (!outranks(caller, target.roleRank)) throw httpError(403, BELOW_YOU);
    await endMembership(tx, organization.id, target.id);
    return readMembership(tx, organization.id, target.id);
  });
}

// Brings back a removed member with the role they had, only when they are below the caller.
export async function reinstateMember(userId: string, membershipId: string) {
  return changeMembership(userId, membershipId, async ({ tx, organization, caller, target }) => {
    if (target.status !== "removed") {
      throw httpError(409, "Only a removed member can be reinstated.");
    }
    if (await isAccountDeleted(tx, target.userId)) {
      throw httpError(409, "That person deleted their account, so they can't be reinstated.");
    }
    if (!outranks(caller, target.roleRank)) throw httpError(403, BELOW_YOU);
    if (organization.memberLimit !== null) {
      const occupiedSeats = await countMembershipsTowardLimit(tx, organization.id);
      if (occupiedSeats >= organization.memberLimit) {
        throw httpError(409, "The organization has reached its member limit.");
      }
    }
    await requireRoomToJoinOrganization(tx, target.userId, LIMIT_MESSAGES.memberFull);

    await updateMembershipStatus(tx, organization.id, target.id, "active");
    return readMembership(tx, organization.id, target.id);
  });
}

// The caller leaves on their own, which takes no capability. Leaving and being removed are the same
// status, so they can come back with an invite either way. The owner must hand the organization to
// someone else first.
export async function leaveOrganization(userId: string, organizationId: string) {
  return inTransaction(async (tx) => {
    const requireActiveMembership = async () => {
      const access = await organizationAccessOf(tx, organizationId, userId);
      if (!access) throw httpError(404, "Organization not found.");
      return access;
    };

    await requireActiveMembership();
    await lockOrganization(tx, organizationId);
    // Read again: ownership may have changed while they waited for the lock.
    const access = await requireActiveMembership();
    if (access.isOwner) {
      throw httpError(
        409,
        "You're the owner. Transfer ownership to another member before you leave.",
      );
    }
    await endMembership(tx, organizationId, access.membership.id);
  });
}

// Hands the organization to another active member. Only the owner can. The new owner is given the
// top role, so what they're shown matches what they can do; the old owner keeps their role.
export async function transferOwnership(
  userId: string,
  organizationId: string,
  membershipId: string,
) {
  return inTransaction(async (tx) => {
    const before = await organizationAccessOf(tx, organizationId, userId);
    if (!before) throw httpError(404, "Organization not found.");
    const organization = await lockOrganization(tx, organizationId);
    const access = await organizationAccessOf(tx, organizationId, userId);
    if (!organization || !access) throw httpError(404, "Organization not found.");
    if (!access.isOwner) throw httpError(403, "Only the owner can transfer ownership.");

    const target = await findMembershipById(tx, organizationId, membershipId);
    if (!target || target.status !== "active") throw httpError(404, "Member not found.");
    if (target.userId === userId) throw httpError(400, "You're already the owner.");
    await requireRoomToOwnOrganization(tx, target.userId, LIMIT_MESSAGES.newOwnerFull);

    const topRole = await findBuiltInRole(tx, TOP_ROLE_NAME);
    if (!topRole) throw new Error("The top built-in role is missing");
    await updateMembershipRole(tx, organizationId, target.id, topRole.id);
    await setOrganizationOwner(tx, organizationId, target.userId);
    return readMembership(tx, organizationId, target.id);
  });
}

export async function endMembership(tx: Executor, organizationId: string, membershipId: string) {
  await updateMembershipStatus(tx, organizationId, membershipId, "removed");
  // Otherwise an old exception would come back if the member is reinstated or joins again. Their
  // classes go too, so coming back doesn't put them back in a class.
  await deleteGardenPermissionsForMembership(tx, membershipId);
  await deleteClassroomMembershipsForMember(tx, membershipId);
}
