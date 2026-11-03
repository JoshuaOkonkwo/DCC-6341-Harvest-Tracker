import { index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { organization, resourceRole } from "./organization.js";
import { profile } from "./profile.js";

// A link or join code that lets people join an organization with a given role. Only organization
// invites exist so far, so resourceRoleId is required; classroom invites will make it optional.
export const organizationInvite = pgTable(
  "organization_invite",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    resourceRoleId: uuid()
      .notNull()
      .references(() => resourceRole.id, { onDelete: "restrict" }),
    token: text().notNull().unique(),
    expiresAt: timestamp({ withTimezone: true }),
    maxUses: integer(),
    useCount: integer().notNull().default(0),
    revokedAt: timestamp({ withTimezone: true }),
    createdByUserId: uuid()
      .notNull()
      .references(() => profile.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("organization_invite_organization_id_idx").on(t.organizationId)],
).enableRLS();
