import { sql } from "drizzle-orm";
import { bigint, check, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { profile } from "./profile.js";

// Details about a file in Storage. The contents are never in the database. A photo's file is
// pending until a photo row points at it.
export const storedFile = pgTable(
  "stored_file",
  {
    id: uuid().primaryKey().defaultRandom(),
    storageBucket: text().notNull(),
    storageObjectKey: text().notNull(),
    originalFilename: text().notNull(),
    mediaType: text().notNull(),
    byteSize: bigint({ mode: "number" }).notNull(),
    sha256Checksum: text(),
    uploadedByUserId: uuid()
      .notNull()
      .references(() => profile.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("stored_file_bucket_object_key_unique").on(t.storageBucket, t.storageObjectKey),
    check("stored_file_byte_size_positive_check", sql`${t.byteSize} > 0`),
  ],
).enableRLS();
