import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { MAX_GRID_SIZE } from "../../lib/gardenGrid.js";
import { organization } from "./organization.js";
import { profile } from "./profile.js";

// A garden is owned by exactly one user (personal) or one organization. Its beds sit on a grid of
// grid_rows by grid_columns; the 5 by 5 default only gives gardens made before the grid a size.
export const garden = pgTable(
  "garden",
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerUserId: uuid().references(() => profile.id),
    organizationId: uuid().references(() => organization.id),
    name: text().notNull(),
    description: text(),
    // A public garden can be viewed by anyone signed in who has its link or QR code. It is never
    // listed for them, and nothing else about access changes.
    isPublic: boolean().notNull().default(false),
    gridRows: integer().notNull().default(5),
    gridColumns: integer().notNull().default(5),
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
    check(
      "garden_grid_size_check",
      sql`${t.gridRows} between 1 and ${sql.raw(String(MAX_GRID_SIZE))}
        and ${t.gridColumns} between 1 and ${sql.raw(String(MAX_GRID_SIZE))}`,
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
    // The cell the bed sits in on the garden's grid, counted from 1. Every bed has one.
    gridRow: integer().notNull(),
    gridColumn: integer().notNull(),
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
    // Two beds can't share a cell of one garden.
    unique("garden_bed_garden_grid_position_unique").on(t.gardenId, t.gridRow, t.gridColumn),
    check("garden_bed_grid_position_check", sql`${t.gridRow} >= 1 and ${t.gridColumn} >= 1`),
  ],
).enableRLS();
