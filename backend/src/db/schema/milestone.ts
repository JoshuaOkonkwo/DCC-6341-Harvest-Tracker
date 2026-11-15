import { index, pgEnum, pgTable, primaryKey, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { planting } from "./planting.js";
import { profile } from "./profile.js";

// The growth stages, in the order a plant goes through them. Which apply to a planting depends on its
// crop category and planting method (see services/growthStages.ts and docs/data-model.md, Milestone).
export const growthStage = pgEnum("growth_stage", [
  "planted",
  "sprouted",
  "true_leaves",
  "growing",
  "flowering",
  "fruiting",
  "first_harvest",
  "continued_harvest",
  "crop_completed",
]);

// A growth stage a planting has reached, once at most. Deleting the planting removes its milestones.
export const milestone = pgTable(
  "milestone",
  {
    id: uuid().primaryKey().defaultRandom(),
    plantingId: uuid()
      .notNull()
      .references(() => planting.id, { onDelete: "cascade" }),
    stage: growthStage().notNull(),
    reachedAt: timestamp({ withTimezone: true }).notNull(),
    recordedByUserId: uuid()
      .notNull()
      .references(() => profile.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("milestone_planting_id_stage_unique").on(t.plantingId, t.stage)],
).enableRLS();

// Who has seen a milestone's congratulation, so it pops up once for each person. Unmarking the stage
// deletes its milestone and so its views.
export const milestoneView = pgTable(
  "milestone_view",
  {
    milestoneId: uuid()
      .notNull()
      .references(() => milestone.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => profile.id, { onDelete: "cascade" }),
    seenAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.milestoneId, t.userId] }),
    index("milestone_view_user_id_idx").on(t.userId),
  ],
).enableRLS();
