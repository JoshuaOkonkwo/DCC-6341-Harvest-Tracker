import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { garden } from "./garden.js";
import { organization, organizationMembership } from "./organization.js";
import { profile } from "./profile.js";

export const classroomStatus = pgEnum("classroom_status", ["active", "archived"]);
export const classroomRole = pgEnum("classroom_role", ["educator", "student"]);

// A class inside an educational organization, such as "Biology, Period 2". Classes group people and
// gardens; they never give anyone access to a garden. That the organization is educational is
// checked by the API, because it spans tables.
export const classroom = pgTable(
  "classroom",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text().notNull(),
    sectionLabel: text(),
    description: text(),
    // One of a fixed set of card colours, which the API checks.
    color: text().notNull().default("green"),
    status: classroomStatus().notNull().default("active"),
    archivedAt: timestamp({ withTimezone: true }),
    createdByUserId: uuid()
      .notNull()
      .references(() => profile.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check(
      "classroom_archived_at_check",
      sql`(${t.status} = 'archived') = (${t.archivedAt} is not null)`,
    ),
    index("classroom_organization_id_idx").on(t.organizationId),
  ],
).enableRLS();

// A member of the organization in a class, as an educator or a student. Removing someone from a
// class deletes the row. The membership must belong to the class's organization, which the API
// checks.
export const classroomMembership = pgTable(
  "classroom_membership",
  {
    id: uuid().primaryKey().defaultRandom(),
    classroomId: uuid()
      .notNull()
      .references(() => classroom.id, { onDelete: "cascade" }),
    organizationMembershipId: uuid()
      .notNull()
      .references(() => organizationMembership.id, { onDelete: "cascade" }),
    role: classroomRole().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("classroom_membership_classroom_member_key").on(
      t.classroomId,
      t.organizationMembershipId,
    ),
    index("classroom_membership_organization_membership_id_idx").on(t.organizationMembershipId),
  ],
).enableRLS();

// A garden of the class's organization that the class uses. It changes nobody's access.
export const classroomGarden = pgTable(
  "classroom_garden",
  {
    classroomId: uuid()
      .notNull()
      .references(() => classroom.id, { onDelete: "cascade" }),
    gardenId: uuid()
      .notNull()
      .references(() => garden.id, { onDelete: "cascade" }),
    addedByUserId: uuid()
      .notNull()
      .references(() => profile.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.classroomId, t.gardenId] }),
    index("classroom_garden_garden_id_idx").on(t.gardenId),
  ],
).enableRLS();
