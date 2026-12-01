import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { classroom } from "./classroom.js";
import { garden, gardenBed } from "./garden.js";
import { growthObservation } from "./growthObservation.js";
import { planting } from "./planting.js";
import { profile } from "./profile.js";
import { storedFile } from "./storedFile.js";

export const classroomActivityStatus = pgEnum("classroom_activity_status", [
  "draft",
  "published",
  "closed",
  "archived",
]);

export const activityRequirementType = pgEnum("activity_requirement_type", [
  "observation",
  "measurement",
  "photo",
]);

export const activitySubmissionStatus = pgEnum("activity_submission_status", [
  "draft",
  "submitted",
  "withdrawn",
]);

export const submissionEvidenceKind = pgEnum("submission_evidence_kind", ["photo", "document"]);

// Work an educator sets a class, such as "Measure the tomatoes in Bed A by Friday". It goes to
// every student of the class. It can be about one of the class's gardens, or one bed or planting in
// one: at most one of the three is set, and the API checks it's in one of the class's gardens.
// Deleting the garden, bed, or planting keeps the activity and drops the link.
export const classroomActivity = pgTable(
  "classroom_activity",
  {
    id: uuid().primaryKey().defaultRandom(),
    classroomId: uuid()
      .notNull()
      .references(() => classroom.id, { onDelete: "cascade" }),
    gardenId: uuid().references(() => garden.id, { onDelete: "set null" }),
    gardenBedId: uuid().references(() => gardenBed.id, { onDelete: "set null" }),
    plantingId: uuid().references(() => planting.id, { onDelete: "set null" }),
    title: text().notNull(),
    instructions: text().notNull(),
    dueAt: timestamp({ withTimezone: true }).notNull(),
    status: classroomActivityStatus().notNull().default("draft"),
    // When it was first published. It stays set when the activity is closed or archived.
    publishedAt: timestamp({ withTimezone: true }),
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
    check(
      "classroom_activity_one_link_check",
      sql`num_nonnulls(${t.gardenId}, ${t.gardenBedId}, ${t.plantingId}) <= 1`,
    ),
    check(
      "classroom_activity_published_at_check",
      sql`(${t.status} = 'draft') = (${t.publishedAt} is null)`,
    ),
    check("classroom_activity_title_not_blank_check", sql`btrim(${t.title}) <> ''`),
    check("classroom_activity_instructions_not_blank_check", sql`btrim(${t.instructions}) <> ''`),
    // A class's activities are listed by due date.
    index("classroom_activity_classroom_id_due_at_idx").on(t.classroomId, t.dueAt),
    // For setting the link to null when a garden, bed, or planting is deleted.
    index("classroom_activity_garden_id_idx").on(t.gardenId),
    index("classroom_activity_garden_bed_id_idx").on(t.gardenBedId),
    index("classroom_activity_planting_id_idx").on(t.plantingId),
  ],
).enableRLS();

// Evidence a student must submit for an activity: at least minimum_count observations, photos, or
// measurements of one metric. A measurement names its metric, and may name the unit expected.
export const activityRequirement = pgTable(
  "activity_requirement",
  {
    id: uuid().primaryKey().defaultRandom(),
    classroomActivityId: uuid()
      .notNull()
      .references(() => classroomActivity.id, { onDelete: "cascade" }),
    requirementType: activityRequirementType().notNull(),
    metricName: text(),
    expectedUnit: text(),
    minimumCount: integer().notNull().default(1),
    instructions: text(),
    // Requirements are shown in the order the educator wrote them.
    position: integer().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check("activity_requirement_minimum_count_check", sql`${t.minimumCount} >= 1`),
    check(
      "activity_requirement_metric_check",
      sql`(${t.requirementType} = 'measurement') = (${t.metricName} is not null)`,
    ),
    check(
      "activity_requirement_unit_check",
      sql`${t.expectedUnit} is null or ${t.requirementType} = 'measurement'`,
    ),
    check(
      "activity_requirement_metric_not_blank_check",
      sql`${t.metricName} is null or btrim(${t.metricName}) <> ''`,
    ),
    check(
      "activity_requirement_unit_not_blank_check",
      sql`${t.expectedUnit} is null or btrim(${t.expectedUnit}) <> ''`,
    ),
    unique("activity_requirement_activity_position_key").on(t.classroomActivityId, t.position),
  ],
).enableRLS();

// One version of a student's work on an activity. Resubmitting adds a version; earlier ones stay as
// history. Who submitted on time, late, or not at all is worked out from the activity's due date and
// the latest submitted version, never stored. The student must be in the activity's class, which
// the API checks. The planting is required when a version is made, and becomes null if the
// planting is deleted, so the submission survives.
export const activitySubmission = pgTable(
  "activity_submission",
  {
    id: uuid().primaryKey().defaultRandom(),
    classroomActivityId: uuid()
      .notNull()
      .references(() => classroomActivity.id, { onDelete: "cascade" }),
    studentUserId: uuid()
      .notNull()
      .references(() => profile.id),
    version: integer().notNull(),
    plantingId: uuid().references(() => planting.id, { onDelete: "set null" }),
    status: activitySubmissionStatus().notNull().default("draft"),
    submittedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique("activity_submission_activity_student_version_key").on(
      t.classroomActivityId,
      t.studentUserId,
      t.version,
    ),
    check("activity_submission_version_check", sql`${t.version} >= 1`),
    check(
      "activity_submission_submitted_at_check",
      sql`${t.status} = 'draft' or ${t.submittedAt} is not null`,
    ),
    index("activity_submission_student_user_id_idx").on(t.studentUserId),
    index("activity_submission_planting_id_idx").on(t.plantingId),
    // Who has submitted each activity: an activity's versions in one status, by student.
    index("activity_submission_activity_status_idx").on(
      t.classroomActivityId,
      t.status,
      t.studentUserId,
    ),
    // A student works on at most one draft of an activity at a time.
    uniqueIndex("activity_submission_one_draft_idx")
      .on(t.classroomActivityId, t.studentUserId)
      .where(sql`${t.status} = 'draft'`),
  ],
).enableRLS();

// The observations a submission version uses as evidence. They aren't copied: the observation
// stays part of its planting's history, and can be evidence in more than one version. The API
// checks it's of the version's planting and was recorded by the student. Deleting the observation
// takes it out of the submission.
export const submissionObservation = pgTable(
  "submission_observation",
  {
    activitySubmissionId: uuid()
      .notNull()
      .references(() => activitySubmission.id, { onDelete: "cascade" }),
    growthObservationId: uuid()
      .notNull()
      .references(() => growthObservation.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.activitySubmissionId, t.growthObservationId] }),
    index("submission_observation_growth_observation_id_idx").on(t.growthObservationId),
  ],
).enableRLS();

// Files attached to a submission version that aren't garden records, such as a photo of a
// worksheet. A file can be kept by the next version, so it's removed once no version has it.
export const submissionEvidence = pgTable(
  "submission_evidence",
  {
    activitySubmissionId: uuid()
      .notNull()
      .references(() => activitySubmission.id, { onDelete: "cascade" }),
    storedFileId: uuid()
      .notNull()
      .references(() => storedFile.id, { onDelete: "cascade" }),
    evidenceKind: submissionEvidenceKind().notNull(),
    caption: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.activitySubmissionId, t.storedFileId] }),
    index("submission_evidence_stored_file_id_idx").on(t.storedFileId),
    check(
      "submission_evidence_caption_not_blank_check",
      sql`${t.caption} is null or btrim(${t.caption}) <> ''`,
    ),
  ],
).enableRLS();
