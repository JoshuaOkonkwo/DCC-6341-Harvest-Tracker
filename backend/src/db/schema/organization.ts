import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { profile } from "./profile.js";

export const organizationType = pgEnum("organization_type", ["standard", "educational"]);
export const membershipStatus = pgEnum("membership_status", ["invited", "active", "removed"]);

export const organization = pgTable(
  "organization",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationType: organizationType().notNull(),
    name: text().notNull(),
    description: text(),
    isPublic: boolean().notNull().default(false),
    memberLimit: integer(),
    createdByUserId: uuid()
      .notNull()
      .references(() => profile.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [check("organization_member_limit_check", sql`${t.memberLimit} >= 1`)],
).enableRLS();

// organizationId and createdByUserId are null for built-in roles (seeded by the app).
export const resourceRole = pgTable(
  "resource_role",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid().references(() => organization.id, { onDelete: "cascade" }),
    name: text().notNull(),
    description: text(),
    isMembershipRole: boolean().notNull().default(false),
    createdByUserId: uuid().references(() => profile.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("resource_role_builtin_name_idx")
      .on(t.name)
      .where(sql`${t.organizationId} is null`),
  ],
).enableRLS();

export const organizationMembership = pgTable(
  "organization_membership",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => profile.id),
    resourceRoleId: uuid()
      .notNull()
      .references(() => resourceRole.id, { onDelete: "restrict" }),
    status: membershipStatus().notNull(),
    joinedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [unique().on(t.organizationId, t.userId)],
).enableRLS();
