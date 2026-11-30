import { and, desc, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import { classroom, organization, organizationInvite, resourceRole } from "../db/schema/index.js";
import { generateInviteToken } from "../lib/inviteToken.js";
import type { Executor } from "./executor.js";
import { pictureKey } from "./organizationRepository.js";
import { afterCursor, createdAtText, toPage, type PageCursor } from "./keysetPage.js";

// An organization invite joins people with a role; a classroom invite joins a class as a student and
// has no role. The table's check constraint holds exactly one of the two.
export type NewOrganizationInvite = {
  organizationId: string;
  expiresAt?: Date;
  maxUses?: number;
  createdByUserId: string;
} & (
  { resourceRoleId: string; classroomId?: never } | { classroomId: string; resourceRoleId?: never }
);

// Which invites a list or revoke covers: an organization's own invites, or one class's.
export type InviteScope = { organizationId: string; classroomId: string | null };

function inScope(scope: InviteScope) {
  return and(
    eq(organizationInvite.organizationId, scope.organizationId),
    scope.classroomId === null
      ? isNull(organizationInvite.classroomId)
      : eq(organizationInvite.classroomId, scope.classroomId),
  );
}

// An invite that can still be used: not revoked, not expired, and not used up. Matches the check
// before joining (`isUsable` in the invite service).
const isWorking = and(
  isNull(organizationInvite.revokedAt),
  or(isNull(organizationInvite.expiresAt), gt(organizationInvite.expiresAt, sql`now()`)),
  or(
    isNull(organizationInvite.maxUses),
    lt(organizationInvite.useCount, organizationInvite.maxUses),
  ),
);

// How much of an invite list to read: only working invites, unless `all` asks for the revoked,
// expired, and used-up ones too.
export type InviteListOptions = { limit: number; after?: PageCursor; all?: boolean };

const MAX_TOKEN_ATTEMPTS = 5;

// A code that is already taken is skipped with ON CONFLICT instead of caught as an error, because
// a unique violation would abort the surrounding transaction when the executor is one.
export async function createInvite(
  executor: Executor,
  input: NewOrganizationInvite,
  options: { generateToken?: () => string } = {},
) {
  const generateToken = options.generateToken ?? generateInviteToken;
  for (let attempt = 0; attempt < MAX_TOKEN_ATTEMPTS; attempt++) {
    const [invite] = await executor
      .insert(organizationInvite)
      .values({ ...input, token: generateToken() })
      .onConflictDoNothing({ target: organizationInvite.token })
      .returning();
    if (invite) return invite;
  }
  throw new Error("Failed to generate a unique invite code");
}

// An organization's own invites, newest first. Revoked, expired, and used-up ones only with `all`.
// Classroom invites are listed with their class instead.
export async function listInvites(
  executor: Executor,
  organizationId: string,
  options: InviteListOptions,
) {
  const { after } = options;
  const rows = await executor
    .select({
      id: organizationInvite.id,
      token: organizationInvite.token,
      roleId: resourceRole.id,
      roleName: resourceRole.name,
      expiresAt: organizationInvite.expiresAt,
      maxUses: organizationInvite.maxUses,
      useCount: organizationInvite.useCount,
      revokedAt: organizationInvite.revokedAt,
      createdByUserId: organizationInvite.createdByUserId,
      createdAt: organizationInvite.createdAt,
      createdAtExact: createdAtText(organizationInvite.createdAt),
    })
    .from(organizationInvite)
    .innerJoin(resourceRole, eq(resourceRole.id, organizationInvite.resourceRoleId))
    .where(
      and(
        inScope({ organizationId, classroomId: null }),
        options.all ? undefined : isWorking,
        afterCursor(
          { createdAt: organizationInvite.createdAt, id: organizationInvite.id },
          after,
          "desc",
        ),
      ),
    )
    .orderBy(desc(organizationInvite.createdAt), desc(organizationInvite.id))
    .limit(options.limit + 1);

  return toPage(rows, options.limit, (row) => row.id);
}

// A class's invites, newest first. Revoked, expired, and used-up ones only with `all`.
export async function listClassroomInvites(
  executor: Executor,
  scope: { organizationId: string; classroomId: string },
  options: InviteListOptions,
) {
  const rows = await executor
    .select({
      id: organizationInvite.id,
      classroomId: organizationInvite.classroomId,
      token: organizationInvite.token,
      expiresAt: organizationInvite.expiresAt,
      maxUses: organizationInvite.maxUses,
      useCount: organizationInvite.useCount,
      revokedAt: organizationInvite.revokedAt,
      createdByUserId: organizationInvite.createdByUserId,
      createdAt: organizationInvite.createdAt,
      createdAtExact: createdAtText(organizationInvite.createdAt),
    })
    .from(organizationInvite)
    .where(
      and(
        inScope(scope),
        options.all ? undefined : isWorking,
        afterCursor(
          { createdAt: organizationInvite.createdAt, id: organizationInvite.id },
          options.after,
          "desc",
        ),
      ),
    )
    .orderBy(desc(organizationInvite.createdAt), desc(organizationInvite.id))
    .limit(options.limit + 1);

  return toPage(rows, options.limit, (row) => row.id);
}

// Revoking twice keeps the first revocation time. Returns undefined when the invite isn't in this
// scope, so an organization's invite can't be revoked as a class's, or the other way round.
export async function revokeInvite(executor: Executor, scope: InviteScope, inviteId: string) {
  const [invite] = await executor
    .update(organizationInvite)
    .set({ revokedAt: sql`coalesce(${organizationInvite.revokedAt}, now())` })
    .where(and(inScope(scope), eq(organizationInvite.id, inviteId)))
    .returning();
  return invite;
}

// For routes that name an organization's invite without its organization. A classroom invite isn't
// found here; it is revoked through its class.
export async function findInviteOrganizationId(executor: Executor, inviteId: string) {
  const [row] = await executor
    .select({ organizationId: organizationInvite.organizationId })
    .from(organizationInvite)
    .where(and(eq(organizationInvite.id, inviteId), isNull(organizationInvite.classroomId)));
  return row?.organizationId;
}

// An invite by its code, with what someone deciding whether to join needs to see. An organization
// invite has the role fields; a classroom invite has the class fields instead.
export async function findInviteByToken(executor: Executor, token: string) {
  const [invite] = await executor
    .select({
      id: organizationInvite.id,
      organizationId: organizationInvite.organizationId,
      organizationName: organization.name,
      organizationType: organization.organizationType,
      // Shown before joining, so someone can tell it's the right organization.
      logoObjectKey: pictureKey(organization.logoStoredFileId),
      roleId: resourceRole.id,
      roleName: resourceRole.name,
      classroomId: classroom.id,
      expiresAt: organizationInvite.expiresAt,
      maxUses: organizationInvite.maxUses,
      useCount: organizationInvite.useCount,
      revokedAt: organizationInvite.revokedAt,
    })
    .from(organizationInvite)
    .innerJoin(organization, eq(organization.id, organizationInvite.organizationId))
    .leftJoin(resourceRole, eq(resourceRole.id, organizationInvite.resourceRoleId))
    // The class must be the invite's organization's, which the API checks when creating one.
    .leftJoin(
      classroom,
      and(
        eq(classroom.id, organizationInvite.classroomId),
        eq(classroom.organizationId, organizationInvite.organizationId),
      ),
    )
    .where(eq(organizationInvite.token, token));
  return invite;
}

export async function countInviteUse(executor: Executor, inviteId: string) {
  await executor
    .update(organizationInvite)
    .set({ useCount: sql`${organizationInvite.useCount} + 1` })
    .where(eq(organizationInvite.id, inviteId));
}
