import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { growthObservation } from "./growthObservation.js";
import { harvest } from "./harvest.js";
import { organization } from "./organization.js";
import { planting } from "./planting.js";
import { profile } from "./profile.js";
import { storedFile } from "./storedFile.js";

// A post on an organization's discussion board. Replies hang under it, one level deep. editedAt is
// set when its author changes it after posting, so the app can say "Edited".
export const discussionPost = pgTable(
  "discussion_post",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    authorUserId: uuid()
      .notNull()
      .references(() => profile.id),
    body: text().notNull(),
    editedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("discussion_post_organization_created_idx").on(t.organizationId, t.createdAt, t.id),
    check("discussion_post_body_not_blank_check", sql`btrim(${t.body}) <> ''`),
  ],
).enableRLS();

// A reply to a post: text only, like a Google Classroom class comment. Deleting the post deletes
// its replies.
export const discussionReply = pgTable(
  "discussion_reply",
  {
    id: uuid().primaryKey().defaultRandom(),
    postId: uuid()
      .notNull()
      .references(() => discussionPost.id, { onDelete: "cascade" }),
    authorUserId: uuid()
      .notNull()
      .references(() => profile.id),
    body: text().notNull(),
    editedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("discussion_reply_post_created_idx").on(t.postId, t.createdAt, t.id),
    check("discussion_reply_body_not_blank_check", sql`btrim(${t.body}) <> ''`),
  ],
).enableRLS();

// A photo on a post, in the order its author put them; the first is shown large. The file lives
// under the organization's discussion folder (lib/photoStorage.ts), so deleting the post, or the
// organization, finds it.
export const discussionPostPhoto = pgTable(
  "discussion_post_photo",
  {
    postId: uuid()
      .notNull()
      .references(() => discussionPost.id, { onDelete: "cascade" }),
    storedFileId: uuid()
      .notNull()
      .unique()
      .references(() => storedFile.id),
    position: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.postId, t.storedFileId] }),
    unique("discussion_post_photo_post_position_key").on(t.postId, t.position),
  ],
).enableRLS();

// A link from a post to one planting, observation, or harvest. Deleting the record deletes the link,
// and the post stays.
export const discussionPostLink = pgTable(
  "discussion_post_link",
  {
    id: uuid().primaryKey().defaultRandom(),
    postId: uuid()
      .notNull()
      .references(() => discussionPost.id, { onDelete: "cascade" }),
    plantingId: uuid().references(() => planting.id, { onDelete: "cascade" }),
    growthObservationId: uuid().references(() => growthObservation.id, { onDelete: "cascade" }),
    harvestId: uuid().references(() => harvest.id, { onDelete: "cascade" }),
    position: integer().notNull(),
  },
  (t) => [
    index("discussion_post_link_post_id_idx").on(t.postId),
    index("discussion_post_link_planting_id_idx").on(t.plantingId),
    index("discussion_post_link_growth_observation_id_idx").on(t.growthObservationId),
    index("discussion_post_link_harvest_id_idx").on(t.harvestId),
    unique("discussion_post_link_post_position_key").on(t.postId, t.position),
    check(
      "discussion_post_link_one_record_check",
      sql`num_nonnulls(${t.plantingId}, ${t.growthObservationId}, ${t.harvestId}) = 1`,
    ),
  ],
).enableRLS();
