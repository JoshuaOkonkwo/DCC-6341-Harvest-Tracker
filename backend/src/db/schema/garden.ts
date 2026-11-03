import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { organization } from "./organization.js";
import { profile } from "./profile.js";

// A garden is owned by exactly one user (personal) or one organization.
export const garden = pgTable(
  "garden",
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerUserId: uuid().references(() => profile.id),
    organizationId: uuid().references(() => organization.id),
    name: text().notNull(),
    description: text(),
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
      "garden_exactly_one_owner_check",
      sql`num_nonnulls(${t.ownerUserId}, ${t.organizationId}) = 1`,
    ),
    index("garden_owner_user_id_idx").on(t.ownerUserId),
    index("garden_organization_id_idx").on(t.organizationId),
  ],
).enableRLS();

export const gardenBed = pgTable(
  "garden_bed",
  {
    id: uuid().primaryKey().defaultRandom(),
    gardenId: uuid()
      .notNull()
      .references(() => garden.id, { onDelete: "cascade" }),
    name: text().notNull(),
    description: text(),
    // Stable and independent of the name, so QR codes keep working after edits.
    qrIdentifier: uuid().notNull().defaultRandom().unique(),
    // Where the bed sits in the garden's grid, counted from 1. Both are empty until it is placed.
    gridRow: integer(),
    gridColumn: integer(),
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
    index("garden_bed_garden_id_idx").on(t.gardenId),
    // Empty positions never clash, so any number of beds can be unplaced.
    unique("garden_bed_garden_grid_position_unique").on(t.gardenId, t.gridRow, t.gridColumn),
    check(
      "garden_bed_grid_position_check",
      sql`(${t.gridRow} is null and ${t.gridColumn} is null)
        or (${t.gridRow} is not null and ${t.gridColumn} is not null
          and ${t.gridRow} >= 1 and ${t.gridColumn} >= 1)`,
    ),
  ],
).enableRLS();
