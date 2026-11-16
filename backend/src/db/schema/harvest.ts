import { sql } from "drizzle-orm";
import { check, index, numeric, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { planting } from "./planting.js";
import { profile } from "./profile.js";

// One harvesting event for a planting. A planting can be harvested any number of times, and a
// harvest doesn't end it. The yield is stored exactly as recorded, never converted. Deleting the
// planting removes its harvests.
export const harvest = pgTable(
  "harvest",
  {
    id: uuid().primaryKey().defaultRandom(),
    plantingId: uuid()
      .notNull()
      .references(() => planting.id, { onDelete: "cascade" }),
    // A calendar day, stored at noon UTC like a planting's date.
    harvestedAt: timestamp({ withTimezone: true }).notNull(),
    yieldQuantity: numeric().notNull(),
    yieldUnit: text().notNull(),
    // Where the harvest went, such as a cafeteria or a food bank. Free text.
    destination: text(),
    notes: text(),
    recordedByUserId: uuid()
      .notNull()
      .references(() => profile.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  // A planting's harvests are read in date order, for its history and yield totals.
  (t) => [
    index("harvest_planting_id_harvested_at_idx").on(t.plantingId, t.harvestedAt),
    check("harvest_yield_quantity_positive_check", sql`${t.yieldQuantity} > 0`),
    check("harvest_yield_unit_not_blank_check", sql`btrim(${t.yieldUnit}) <> ''`),
  ],
).enableRLS();
