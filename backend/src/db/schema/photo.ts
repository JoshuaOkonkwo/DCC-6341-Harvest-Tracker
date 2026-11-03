import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { planting } from "./planting.js";
import { storedFile } from "./storedFile.js";

// Attaches one stored file to a planting. Observations and harvests join in when those tables exist.
export const photo = pgTable(
  "photo",
  {
    id: uuid().primaryKey().defaultRandom(),
    storedFileId: uuid()
      .notNull()
      .unique()
      .references(() => storedFile.id),
    plantingId: uuid()
      .notNull()
      .references(() => planting.id, { onDelete: "cascade" }),
    caption: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("photo_planting_id_idx").on(t.plantingId)],
).enableRLS();
