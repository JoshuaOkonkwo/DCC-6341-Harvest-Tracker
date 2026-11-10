import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { planting } from "./planting.js";
import { profile } from "./profile.js";

// One time-stamped observation of a planting: notes, measurements, or both. Deleting the planting
// removes its observations.
export const growthObservation = pgTable(
  "growth_observation",
  {
    id: uuid().primaryKey().defaultRandom(),
    plantingId: uuid()
      .notNull()
      .references(() => planting.id, { onDelete: "cascade" }),
    observedAt: timestamp({ withTimezone: true }).notNull(),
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
  // A planting's observations are read in time order, for its history and growth charts.
  (t) => [index("growth_observation_planting_id_observed_at_idx").on(t.plantingId, t.observedAt)],
).enableRLS();

// One numeric value recorded in an observation. metric_name and unit are free text so custom
// metrics and units work. The value is stored exactly as recorded, never converted.
export const observationMeasurement = pgTable(
  "observation_measurement",
  {
    id: uuid().primaryKey().defaultRandom(),
    growthObservationId: uuid().notNull(),
    metricName: text().notNull(),
    value: numeric().notNull(),
    unit: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Named here because the generated name is longer than Postgres's 63-character limit.
    foreignKey({
      name: "observation_measurement_growth_observation_id_fk",
      columns: [t.growthObservationId],
      foreignColumns: [growthObservation.id],
    }).onDelete("cascade"),
    index("observation_measurement_growth_observation_id_idx").on(t.growthObservationId),
    check("observation_measurement_value_non_negative_check", sql`${t.value} >= 0`),
    check("observation_measurement_metric_name_not_blank_check", sql`btrim(${t.metricName}) <> ''`),
    check("observation_measurement_unit_not_blank_check", sql`btrim(${t.unit}) <> ''`),
  ],
).enableRLS();
