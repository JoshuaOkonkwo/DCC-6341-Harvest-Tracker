import { db } from "../db/index.js";
import { httpError } from "../lib/httpError.js";
import { normalizeInviteToken } from "../lib/inviteToken.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import {
  countInviteUse,
  createInvite,
  findInviteByToken,
  findInviteOrganizationId,
  listInvites,
  revokeInvite,
} from "../repositories/organizationInviteRepository.js";
import {
  activateMembership,
  countMembershipsTowardLimit,
  findMembershipByUser,
  findOrganizationSettings,
  lockOrganization,
} from "../repositories/organizationMemberRepository.js";
import type { PageCursor } from "../repositories/keysetPage.js";
import { getRoleCapabilityKeys } from "../repositories/resourceRoleRepository.js";
import { requireAssignableRole } from "./membershipRoles.js";
import { requireCapability, requireCapabilityAndLock } from "./organizationAccess.js";
import { limitFailedAttempts, type FailedAttemptLimit } from "./rateLimit.js";

const DAY_MS = 24 * 60 * 60 * 1000;

// How long an invite lasts, as the choices a manager is offered.
const LIFETIME_MS = { "1d": DAY_MS, "7d": 7 * DAY_MS, "30d": 30 * DAY_MS, never: null } as const;

export type InviteExpiry = keyof typeof LIFETIME_MS;
export type InvitePage = { limit: number; after?: PageCursor };

const MANAGE_MEMBERS_DENIED = "Only members who manage the organization can manage its invites.";

// The same answer for a code that never existed and one that stopped working, so guessing can't tell
// them apart.
const INVITE_NOT_USABLE = "This invite isn't valid or has expired.";
const ORGANIZATION_FULL = "This organization has reached its member limit.";

// Invite codes are short enough to guess, so an account gets a limited number of wrong ones. Looking
// up and joining share the count. Only a code that doesn't work uses up a try.
const WRONG_CODE_LIMIT: FailedAttemptLimit = {
  action: "invite-code",
  maxFailures: 10,
  windowSeconds: 60,
  isFailure: (error) => (error as { status?: number }).status === 404,
};

type FoundInvite = NonNullable<Awaited<ReturnType<typeof findInviteByToken>>>;

function isUsable(invite: FoundInvite) {
  if (invite.revokedAt) return false;
  if (invite.expiresAt && invite.expiresAt <= new Date()) return false;
  return invite.maxUses === null || invite.useCount < invite.maxUses;
}

async function requireUsableInvite(executor: Executor, token: string) {
  const invite = await findInviteByToken(executor, token);
  if (!invite || !isUsable(invite)) throw httpError(404, INVITE_NOT_USABLE);
  return invite;
}

async function requireSeat(
  executor: Executor,
  organizationId: string,
  memberLimit: number | null | undefined,
) {
  if (memberLimit === null || memberLimit === undefined) return;
  const occupiedSeats = await countMembershipsTowardLimit(executor, organizationId);
  if (occupiedSeats >= memberLimit) throw httpError(409, ORGANIZATION_FULL);
}

// What someone holding a code sees before deciding to join. Nothing changes.
export async function lookUpOrganizationInvite(userId: string, typedToken: string) {
  const token = normalizeInviteToken(typedToken);
  return limitFailedAttempts(userId, WRONG_CODE_LIMIT, async () => {
    const invite = await requireUsableInvite(db, token);
    const membership = await findMembershipByUser(db, invite.organizationId, userId);
    const alreadyMember = membership?.status === "active";
    if (!alreadyMember && membership?.status !== "invited") {
      const settings = await findOrganizationSettings(db, invite.organizationId);
      await requireSeat(db, invite.organizationId, settings?.memberLimit);
    }
    return {
      organizationId: invite.organizationId,
      organizationName: invite.organizationName,
      organizationType: invite.organizationType,
      roleName: invite.roleName,
      // A Student's role can't see gardens: they reach them through classrooms.
      roleCanViewGardens: (await getRoleCapabilityKeys(db, invite.roleId)).includes("view"),
      alreadyMember,
    };
  });
}

// Joins the organization with a code. Someone already in it stays as they are, and the invite isn't
// used up. Someone who was removed or left comes back with the invite's role.
export async function redeemOrganizationInvite(userId: string, typedToken: string) {
  const token = normalizeInviteToken(typedToken);
  return limitFailedAttempts(userId, WRONG_CODE_LIMIT, () =>
    inTransaction(async (tx) => {
      const { organizationId } = await requireUsableInvite(tx, token);
      // The lock makes joiners wait for each other, so two can't take the last seat or the last use.
      // The invite is read again because it may have changed while this request waited.
      const organization = await lockOrganization(tx, organizationId);
      const invite = await requireUsableInvite(tx, token);

      const existing = await findMembershipByUser(tx, organizationId, userId);
      if (existing?.status === "active") return { membership: existing, joined: false };
      // An invited person's seat is already counted.
      if (existing?.status !== "invited") {
        await requireSeat(tx, organizationId, organization?.memberLimit);
      }

      const membership = await activateMembership(tx, organizationId, userId, invite.roleId);
      await countInviteUse(tx, invite.id);
      return { membership, joined: true };
    }),
  );
}

export async function createOrganizationInvite(
  userId: string,
  organizationId: string,
  input: { resourceRoleId: string; expiresIn?: InviteExpiry; maxUses?: number },
) {
  return inTransaction(async (tx) => {
    const { organization, caller } = await requireCapabilityAndLock(tx, {
      organizationId,
      userId,
      capability: "manage_members",
      denied: MANAGE_MEMBERS_DENIED,
    });
    const role = await requireAssignableRole(
      tx,
      organization.organizationType,
      input.resourceRoleId,
      caller,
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
