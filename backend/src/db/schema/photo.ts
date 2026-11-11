import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { growthObservation } from "./growthObservation.js";
import { planting } from "./planting.js";
import { storedFile } from "./storedFile.js";

// Attaches one stored file to a planting or to one of its growth observations, never both. Either
// way the file is stored under the planting (see lib/photoStorage.ts), so deleting the planting finds
// it. Harvests join in when that table exists.
export const photo = pgTable(
  "photo",
  {
    id: uuid().primaryKey().defaultRandom(),
    storedFileId: uuid()
      .notNull()
      .unique()
      .references(() => storedFile.id),
    plantingId: uuid().references(() => planting.id, { onDelete: "cascade" }),
    growthObservationId: uuid().references(() => growthObservation.id, { onDelete: "cascade" }),
    caption: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("photo_planting_id_idx").on(t.plantingId),
    index("photo_growth_observation_id_idx").on(t.growthObservationId),
    check(
      "photo_one_parent_check",
      sql`(${t.plantingId} is null) <> (${t.growthObservationId} is null)`,
    ),
  ],
).enableRLS();
