import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { gardenBed } from "./garden.js";
import { profile } from "./profile.js";

export const plantingStatus = pgEnum("planting_status", ["planned", "active", "completed"]);
// Which growth stages apply to a planting (see milestone.ts and docs/data-model.md, Milestone).
export const cropCategory = pgEnum("crop_category", ["leafy_green", "fruiting", "root"]);
export const plantingMethod = pgEnum("planting_method", ["seed", "transplant"]);

// A crop or batch planted in a bed. Deleting the bed removes its plantings.
export const planting = pgTable(
  "planting",
  {
    id: uuid().primaryKey().defaultRandom(),
    gardenBedId: uuid()
      .notNull()
      .references(() => gardenBed.id, { onDelete: "cascade" }),
    cropName: text().notNull(),
    variety: text(),
    // The API always sets these. The defaults filled in plantings made before they existed, with the
    // values that offer every growth stage, and stay so older inserts keep working.
    cropCategory: cropCategory().notNull().default("fruiting"),
    plantingMethod: plantingMethod().notNull().default("seed"),
    plantedAt: timestamp({ withTimezone: true }).notNull(),
    initialQuantity: numeric().notNull(),
    initialQuantityUnit: text().notNull(),
    // The planting's cell in its bed's grid, counted from 1. Only unfinished plantings need a cell of
    // their own: a completed one keeps its place as history and frees it for the next crop.
    gridRow: integer().notNull(),
    gridColumn: integer().notNull(),
    expectedHarvestAt: timestamp({ withTimezone: true }),
    expectedYieldQuantity: numeric(),
    expectedYieldUnit: text(),
    status: plantingStatus().notNull().default("active"),
    endedAt: timestamp({ withTimezone: true }),
    notes: text(),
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
    index("planting_garden_bed_id_idx").on(t.gardenBedId),
    check("planting_initial_quantity_positive_check", sql`${t.initialQuantity} > 0`),
    check(
      "planting_expected_yield_check",
      sql`(${t.expectedYieldQuantity} is null and ${t.expectedYieldUnit} is null)
        or (${t.expectedYieldQuantity} is not null and ${t.expectedYieldQuantity} > 0
          and ${t.expectedYieldUnit} is not null)`,
    ),
    check("planting_ended_at_check", sql`(${t.status} = 'completed') = (${t.endedAt} is not null)`),
    check("planting_grid_position_check", sql`${t.gridRow} >= 1 and ${t.gridColumn} >= 1`),
    uniqueIndex("planting_grid_position_unique")
      .on(t.gardenBedId, t.gridRow, t.gridColumn)
      .where(sql`${t.status} <> 'completed'`),
  ],
).enableRLS();
