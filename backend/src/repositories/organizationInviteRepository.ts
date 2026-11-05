import { and, desc, eq, sql } from "drizzle-orm";
import { organization, organizationInvite, resourceRole } from "../db/schema/index.js";
import { generateInviteToken } from "../lib/inviteToken.js";
import type { Executor } from "./executor.js";
import { afterCursor, createdAtText, toPage, type PageCursor } from "./keysetPage.js";

export type NewOrganizationInvite = {
  organizationId: string;
  resourceRoleId: string;
  expiresAt?: Date;
  maxUses?: number;
  createdByUserId: string;
};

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

// Newest first. Revoked and expired invites are included, so a manager can see them.
export async function listInvites(
  executor: Executor,
  organizationId: string,
  options: { limit: number; after?: PageCursor },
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
        eq(organizationInvite.organizationId, organizationId),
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

// Revoking twice keeps the first revocation time. Returns undefined when the invite isn't in this
// organization.
export async function revokeInvite(executor: Executor, organizationId: string, inviteId: string) {
  const [invite] = await executor
    .update(organizationInvite)
    .set({ revokedAt: sql`coalesce(${organizationInvite.revokedAt}, now())` })
    .where(
      and(
        eq(organizationInvite.organizationId, organizationId),
        eq(organizationInvite.id, inviteId),
      ),
    )
    .returning();
  return invite;
}

// For routes that name an invite without its organization.
export async function findInviteOrganizationId(executor: Executor, inviteId: string) {
  const [row] = await executor
    .select({ organizationId: organizationInvite.organizationId })
    .from(organizationInvite)
    .where(eq(organizationInvite.id, inviteId));
  return row?.organizationId;
}

// An invite by its code, with what someone deciding whether to join needs to see.
export async function findInviteByToken(executor: Executor, token: string) {
  const [invite] = await executor
    .select({
      id: organizationInvite.id,
      organizationId: organizationInvite.organizationId,
      organizationName: organization.name,
      organizationType: organization.organizationType,
      roleId: resourceRole.id,
      roleName: resourceRole.name,
      expiresAt: organizationInvite.expiresAt,
      maxUses: organizationInvite.maxUses,
      useCount: organizationInvite.useCount,
      revokedAt: organizationInvite.revokedAt,
    })
    .from(organizationInvite)
    .innerJoin(organization, eq(organization.id, organizationInvite.organizationId))
    .innerJoin(resourceRole, eq(resourceRole.id, organizationInvite.resourceRoleId))
    .where(eq(organizationInvite.token, token));
  return invite;
}

export async function countInviteUse(executor: Executor, inviteId: string) {
  await executor
    .update(organizationInvite)
    .set({ useCount: sql`${organizationInvite.useCount} + 1` })
    .where(eq(organizationInvite.id, inviteId));
}
