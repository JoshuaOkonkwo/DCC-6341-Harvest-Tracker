import { httpError } from "../lib/httpError.js";
import { inTransaction } from "../repositories/executor.js";
import {
  createInvite,
  findInviteOrganizationId,
  listInvites,
  revokeInvite,
} from "../repositories/organizationInviteRepository.js";
import type { PageCursor } from "../repositories/keysetPage.js";
import { requireAssignableRole } from "./membershipRoles.js";
import { requireCapability, requireCapabilityAndLock } from "./organizationAccess.js";

const DAY_MS = 24 * 60 * 60 * 1000;

// How long an invite lasts, as the choices a manager is offered.
const LIFETIME_MS = { "1d": DAY_MS, "7d": 7 * DAY_MS, "30d": 30 * DAY_MS, never: null } as const;

export type InviteExpiry = keyof typeof LIFETIME_MS;
export type InvitePage = { limit: number; after?: PageCursor };

const MANAGE_MEMBERS_DENIED = "Only members who manage the organization can manage its invites.";

export async function createOrganizationInvite(
  userId: string,
  organizationId: string,
  input: { resourceRoleId: string; expiresIn?: InviteExpiry; maxUses?: number },
) {
  return inTransaction(async (tx) => {
    const { organization } = await requireCapabilityAndLock(tx, {
      organizationId,
      userId,
      capability: "manage_members",
      denied: MANAGE_MEMBERS_DENIED,
    });
    const role = await requireAssignableRole(
      tx,
      organization.organizationType,
      input.resourceRoleId,
    );

    const lifetime = LIFETIME_MS[input.expiresIn ?? "7d"];
    return createInvite(tx, {
      organizationId,
      resourceRoleId: role.id,
      expiresAt: lifetime === null ? undefined : new Date(Date.now() + lifetime),
      maxUses: input.maxUses,
      createdByUserId: userId,
    });
  });
}

export async function listOrganizationInvites(
  userId: string,
  organizationId: string,
  page: InvitePage,
) {
  return inTransaction(async (tx) => {
    await requireCapability(tx, {
      organizationId,
      userId,
      capability: "manage_members",
      denied: MANAGE_MEMBERS_DENIED,
    });
    return listInvites(tx, organizationId, page);
  });
}

export async function revokeOrganizationInvite(userId: string, inviteId: string) {
  return inTransaction(async (tx) => {
    const organizationId = await findInviteOrganizationId(tx, inviteId);
    if (!organizationId) throw httpError(404, "Invite not found.");
    await requireCapability(tx, {
      organizationId,
      userId,
      capability: "manage_members",
      denied: MANAGE_MEMBERS_DENIED,
      notFound: "Invite not found.",
    });

    const revoked = await revokeInvite(tx, organizationId, inviteId);
    if (!revoked) throw httpError(404, "Invite not found.");
    return revoked;
  });
}
