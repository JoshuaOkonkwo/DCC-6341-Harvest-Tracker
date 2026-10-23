import { and, desc, eq, lt, or, sql } from "drizzle-orm";
import { organizationInvite, resourceRole } from "../db/schema/index.js";
import { generateInviteToken } from "../lib/inviteToken.js";
import type { Executor } from "./executor.js";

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

// Where the previous page ended. createdAt is the database's own text, because a JS Date would drop
// microseconds and make the last row of a page appear again on the next one.
export type InviteCursor = { createdAt: string; id: string };

// Newest first. Revoked and expired invites are included, so a manager can see them.
export async function listInvites(
  executor: Executor,
  organizationId: string,
  options: { limit: number; after?: InviteCursor },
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
      createdAtExact: sql<string>`${organizationInvite.createdAt}::text`,
    })
    .from(organizationInvite)
    .innerJoin(resourceRole, eq(resourceRole.id, organizationInvite.resourceRoleId))
    .where(
      and(
        eq(organizationInvite.organizationId, organizationId),
        after
          ? or(
              lt(organizationInvite.createdAt, sql`${after.createdAt}::timestamptz`),
              and(
                eq(organizationInvite.createdAt, sql`${after.createdAt}::timestamptz`),
                lt(organizationInvite.id, after.id),
              ),
            )
          : undefined,
      ),
    )
    .orderBy(desc(organizationInvite.createdAt), desc(organizationInvite.id))
    .limit(options.limit + 1);

  const page = rows.slice(0, options.limit);
  const last = page.at(-1);
  const next: InviteCursor | null =
    rows.length > options.limit && last ? { createdAt: last.createdAtExact, id: last.id } : null;
  return { items: page.map(({ createdAtExact: _exact, ...item }) => item), next };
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
