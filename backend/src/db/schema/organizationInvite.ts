import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { classroom } from "./classroom.js";
import { organization, resourceRole } from "./organization.js";
import { profile } from "./profile.js";

// A link or join code that lets people join an organization with a given role, or a class within it
// as a student. A classroom invite has classroomId and no role; an organization invite has a role and
// no classroomId. That the class belongs to organizationId is checked by the API, because it spans
// tables. Codes are unique across both kinds, so one invite link and one code box work for either.
export const organizationInvite = pgTable(
  "organization_invite",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    classroomId: uuid().references(() => classroom.id, { onDelete: "cascade" }),
    resourceRoleId: uuid().references(() => resourceRole.id, { onDelete: "restrict" }),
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
  (t) => [
    check(
      "organization_invite_kind_check",
      sql`(${t.classroomId} is null) <> (${t.resourceRoleId} is null)`,
    ),
    index("organization_invite_organization_id_idx").on(t.organizationId),
    index("organization_invite_classroom_id_idx").on(t.classroomId),
  ],
).enableRLS();
