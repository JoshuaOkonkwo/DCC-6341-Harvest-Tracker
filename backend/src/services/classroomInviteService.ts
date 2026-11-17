import { httpError } from "../lib/httpError.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import {
  createInvite,
  listClassroomInvites,
  revokeInvite,
} from "../repositories/organizationInviteRepository.js";
import { lockOrganization } from "../repositories/organizationMemberRepository.js";
import { requireAction, requireClassroom } from "./classroomService.js";
import {
  CLASSROOM_ARCHIVED,
  inviteExpiresAt,
  type InviteExpiry,
  type InvitePage,
} from "./organizationInviteService.js";

// Codes that let members of a class's organization join it as students. They're redeemed through
// the same lookup and redeem endpoints as organization invites; see organizationInviteService.ts.
// The people who may add students (the class's educators and Managers) make, see, and revoke them.

const INVITES_DENIED = "Only this class's educators and Managers can manage its invites.";
const INVITE_NOT_FOUND = "Invite not found.";

async function requireInviteManager(tx: Executor, classroomId: string, userId: string) {
  const context = await requireClassroom(tx, classroomId, userId);
  requireAction(context, "manage_students", INVITES_DENIED);
  return context.classroom;
}

// The organization is locked and the caller checked again, so someone moved to Viewer while this
// waited can't make a code. An archived class takes no new students, so it gets no new codes.
export async function createClassroomInvite(
  userId: string,
  classroomId: string,
  input: { expiresIn?: InviteExpiry; maxUses?: number },
) {
  return inTransaction(async (tx) => {
    const before = await requireInviteManager(tx, classroomId, userId);
    await lockOrganization(tx, before.organizationId);
    const classroom = await requireInviteManager(tx, classroomId, userId);
    if (classroom.status === "archived") throw httpError(409, CLASSROOM_ARCHIVED);

    const { resourceRoleId: _role, ...invite } = await createInvite(tx, {
      organizationId: classroom.organizationId,
      classroomId,
      expiresAt: inviteExpiresAt(input.expiresIn),
      maxUses: input.maxUses,
      createdByUserId: userId,
    });
    return invite;
  });
}

export async function listInvitesOfClassroom(
  userId: string,
  classroomId: string,
  page: InvitePage,
) {
  return inTransaction(async (tx) => {
    const classroom = await requireInviteManager(tx, classroomId, userId);
    return listClassroomInvites(
      tx,
      { organizationId: classroom.organizationId, classroomId },
      page,
    );
  });
}

// Only one of this class's own invites can be revoked here; any other id is not found.
export async function revokeClassroomInvite(userId: string, classroomId: string, inviteId: string) {
  return inTransaction(async (tx) => {
    const classroom = await requireInviteManager(tx, classroomId, userId);
    const revoked = await revokeInvite(
      tx,
      { organizationId: classroom.organizationId, classroomId },
      inviteId,
    );
    if (!revoked) throw httpError(404, INVITE_NOT_FOUND);
    return revoked;
  });
}
