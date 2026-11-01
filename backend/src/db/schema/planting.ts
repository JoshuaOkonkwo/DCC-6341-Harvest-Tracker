import { sql } from "drizzle-orm";
import { check, index, numeric, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { gardenBed } from "./garden.js";
import { profile } from "./profile.js";

export const plantingStatus = pgEnum("planting_status", ["planned", "active", "completed"]);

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
    plantedAt: timestamp({ withTimezone: true }).notNull(),
    initialQuantity: numeric().notNull(),
    initialQuantityUnit: text().notNull(),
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
  ],
).enableRLS();
