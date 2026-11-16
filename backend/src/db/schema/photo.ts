import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { growthObservation } from "./growthObservation.js";
import { harvest } from "./harvest.js";
import { planting } from "./planting.js";
import { storedFile } from "./storedFile.js";

// Attaches one stored file to exactly one of a planting, one of its growth observations, or one of
// its harvests. Whichever it is, the file is stored under the planting (see lib/photoStorage.ts), so
// deleting the planting finds it.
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
    harvestId: uuid().references(() => harvest.id, { onDelete: "cascade" }),
    caption: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("photo_planting_id_idx").on(t.plantingId),
    index("photo_growth_observation_id_idx").on(t.growthObservationId),
    index("photo_harvest_id_idx").on(t.harvestId),
    check(
      "photo_one_parent_check",
      sql`num_nonnulls(${t.plantingId}, ${t.growthObservationId}, ${t.harvestId}) = 1`,
    ),
  ],
).enableRLS();
