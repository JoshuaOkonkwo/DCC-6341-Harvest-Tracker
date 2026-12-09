import { db } from "../db/index.js";
import { httpError } from "../lib/httpError.js";
import { normalizeInviteToken } from "../lib/inviteToken.js";
import { LIMIT_MESSAGES, LIMITS } from "../lib/limits.js";
import { createPhotoViewUrl } from "../lib/photoStorage.js";
import {
  describeClassrooms,
  findClassroom,
  findClassroomRole,
  insertClassroomMembers,
} from "../repositories/classroomRepository.js";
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
import { countActiveMemberships } from "../repositories/limitRepository.js";
import { getRoleCapabilityKeys } from "../repositories/resourceRoleRepository.js";
import { requireRoomToJoinOrganization } from "./limits.js";
import { requireAssignableRole } from "./membershipRoles.js";
import { requireCapability, requireCapabilityAndLock } from "./organizationAccess.js";
import { limitFailedAttempts, type FailedAttemptLimit } from "./rateLimit.js";

const DAY_MS = 24 * 60 * 60 * 1000;

// How long an invite lasts, as the choices a manager or educator is offered.
const LIFETIME_MS = { "1d": DAY_MS, "7d": 7 * DAY_MS, "30d": 30 * DAY_MS, never: null } as const;

export type InviteExpiry = keyof typeof LIFETIME_MS;
// `all` adds the revoked, expired, and used-up invites to a list.
export type InvitePage = { limit: number; after?: PageCursor; all?: boolean };

// When an invite made now stops working. Seven days unless told otherwise; undefined is never.
export function inviteExpiresAt(expiresIn: InviteExpiry = "7d") {
  const lifetime = LIFETIME_MS[expiresIn];
  return lifetime === null ? undefined : new Date(Date.now() + lifetime);
}

const MANAGE_MEMBERS_DENIED = "Only members who manage the organization can manage its invites.";

// The same answer for a code that never existed and one that stopped working, so guessing can't tell
// them apart.
const INVITE_NOT_USABLE = "This invite isn't valid or has expired.";
const ORGANIZATION_FULL = "This organization has reached its member limit.";
export const CLASSROOM_ARCHIVED = "This class is archived.";

// Invite codes are short enough to guess, so an account gets a limited number of wrong ones. Looking
// up and joining share the count. Only a code that doesn't work uses up a try.
const WRONG_CODE_LIMIT: FailedAttemptLimit = {
  action: "invite-code",
  maxFailures: 10,
  windowSeconds: 60,
  isFailure: (error) => (error as { status?: number }).status === 404,
};

type FoundInvite = NonNullable<Awaited<ReturnType<typeof findInviteByToken>>>;
type ClassroomInvite = FoundInvite & { classroomId: string };
type OrganizationInvite = FoundInvite & { roleId: string; roleName: string };

function isForClassroom(invite: FoundInvite): invite is ClassroomInvite {
  return invite.classroomId !== null;
}

// The table holds a role or a class on every invite, so this only fails if that ever breaks.
function asOrganizationInvite(invite: FoundInvite): OrganizationInvite {
  if (invite.roleId === null || invite.roleName === null) {
    throw new Error(`Invite ${invite.id} has neither a class nor a role`);
  }
  return { ...invite, roleId: invite.roleId, roleName: invite.roleName };
}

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

// A class code only works for active members of the class's organization; it never joins anyone to
// the organization. The answer names the organization, so the person knows what to join first. The
// code is right, so neither this nor an archived class uses up a try against the wrong-code limit.
async function requireJoinableClassroom(
  executor: Executor,
  invite: ClassroomInvite,
  userId: string,
) {
  const membership = await findMembershipByUser(executor, invite.organizationId, userId);
  if (membership?.status !== "active") {
    throw httpError(403, `Join ${invite.organizationName} before joining this class.`);
  }
  const found = await findClassroom(executor, invite.classroomId);
  if (!found) throw httpError(404, INVITE_NOT_USABLE);
  if (found.status === "archived") throw httpError(409, CLASSROOM_ARCHIVED);
  return { membership, classroom: found };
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

// What someone holding a class code sees before deciding to join: the class, and its educators by
// name so they can tell it's the right one.
async function describeClassroomInvite(invite: ClassroomInvite, userId: string) {
  const { membership, classroom } = await requireJoinableClassroom(db, invite, userId);
  const summary = (await describeClassrooms(db, [classroom.id], membership.id)).get(classroom.id);
  return {
    kind: "classroom" as const,
    organizationId: invite.organizationId,
    organizationName: invite.organizationName,
    classroomId: classroom.id,
    classroomName: classroom.name,
    sectionLabel: classroom.sectionLabel,
    color: classroom.color,
    logoUrl: await createPhotoViewUrl(invite.logoObjectKey),
    educators: (summary?.educators ?? []).map(({ firstName, lastName }) => ({
      firstName,
      lastName,
    })),
    alreadyMember: (summary?.myRole ?? null) !== null,
  };
}

// What someone holding a code sees before deciding to join. Nothing changes. `kind` says whether the
// code joins the organization or one of its classes, so one box can take either.
export async function lookUpOrganizationInvite(userId: string, typedToken: string) {
  const token = normalizeInviteToken(typedToken);
  return limitFailedAttempts(userId, WRONG_CODE_LIMIT, async () => {
    const found = await requireUsableInvite(db, token);
    if (isForClassroom(found)) return describeClassroomInvite(found, userId);
    const invite = asOrganizationInvite(found);
    const membership = await findMembershipByUser(db, invite.organizationId, userId);
    const alreadyMember = membership?.status === "active";
    if (!alreadyMember && membership?.status !== "invited") {
      const settings = await findOrganizationSettings(db, invite.organizationId);
      await requireSeat(db, invite.organizationId, settings?.memberLimit);
      if ((await countActiveMemberships(db, userId)) >= LIMITS.organizationsPerPerson) {
        throw httpError(409, LIMIT_MESSAGES.organizations);
      }
    }
    return {
      kind: "organization" as const,
      organizationId: invite.organizationId,
      organizationName: invite.organizationName,
      organizationType: invite.organizationType,
      logoUrl: await createPhotoViewUrl(invite.logoObjectKey),
      roleName: invite.roleName,
      // Every built-in role can view gardens, but the app shouldn't promise gardens a role can't see.
      roleCanViewGardens: (await getRoleCapabilityKeys(db, invite.roleId)).includes("view"),
      alreadyMember,
    };
  });
}

// Joins a class as a student. Someone already in it, as a student or an educator, stays as they are,
// and the invite isn't used up. The caller holds the organization lock.
async function joinClassroom(tx: Executor, invite: ClassroomInvite, userId: string) {
  const { membership, classroom } = await requireJoinableClassroom(tx, invite, userId);
  const answer = (role: "educator" | "student") => ({
    kind: "classroom" as const,
    organizationId: invite.organizationId,
    classroomId: classroom.id,
    role,
  });
  const existing = await findClassroomRole(tx, classroom.id, membership.id);
  if (existing) return { membership: answer(existing), joined: false };
  await insertClassroomMembers(tx, classroom.id, "student", [membership.id]);
  await countInviteUse(tx, invite.id);
  return { membership: answer("student"), joined: true };
}

// Joins with a code: the organization, or one of its classes. Someone already in it stays as they
// are, and the invite isn't used up. Someone who was removed from or left the organization comes back
// with the invite's role.
export async function redeemOrganizationInvite(userId: string, typedToken: string) {
  const token = normalizeInviteToken(typedToken);
  return limitFailedAttempts(userId, WRONG_CODE_LIMIT, () =>
    inTransaction(async (tx) => {
      const { organizationId } = await requireUsableInvite(tx, token);
      // The lock makes joiners wait for each other, so two can't take the last seat or the last use,
      // and nobody joins a class while being removed from the organization. The invite is read again
      // because it may have changed while this request waited.
      const organization = await lockOrganization(tx, organizationId);
      const found = await requireUsableInvite(tx, token);
      if (isForClassroom(found)) return joinClassroom(tx, found, userId);
      const invite = asOrganizationInvite(found);

      const existing = await findMembershipByUser(tx, organizationId, userId);
      const kind = "organization" as const;
      if (existing?.status === "active") {
        return { membership: { kind, ...existing }, joined: false };
      }
      // An invited person's seat is already counted.
      if (existing?.status !== "invited") {
        await requireSeat(tx, organizationId, organization?.memberLimit);
      }
      await requireRoomToJoinOrganization(tx, userId);

      const membership = await activateMembership(tx, organizationId, userId, invite.roleId);
      await countInviteUse(tx, invite.id);
      return { membership: { kind, ...membership }, joined: true };
    }),
  );
}

export async function createOrganizationInvite(
  userId: string,
  organizationId: string,
  input: { resourceRoleId: string; expiresIn?: InviteExpiry; maxUses?: number },
) {
  return inTransaction(async (tx) => {
    const { caller } = await requireCapabilityAndLock(tx, {
      organizationId,
      userId,
      capability: "manage_members",
      denied: MANAGE_MEMBERS_DENIED,
    });
    const role = await requireAssignableRole(tx, input.resourceRoleId, caller);

    return createInvite(tx, {
      organizationId,
      resourceRoleId: role.id,
      expiresAt: inviteExpiresAt(input.expiresIn),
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

    const revoked = await revokeInvite(tx, { organizationId, classroomId: null }, inviteId);
    if (!revoked) throw httpError(404, "Invite not found.");
    return revoked;
  });
}
