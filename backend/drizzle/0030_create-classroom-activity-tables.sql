CREATE TYPE "public"."activity_requirement_type" AS ENUM('observation', 'measurement', 'photo');--> statement-breakpoint
CREATE TYPE "public"."activity_submission_status" AS ENUM('draft', 'submitted', 'withdrawn');--> statement-breakpoint
CREATE TYPE "public"."classroom_activity_status" AS ENUM('draft', 'published', 'closed', 'archived');--> statement-breakpoint
CREATE TABLE "activity_requirement" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"classroom_activity_id" uuid NOT NULL,
	"requirement_type" "activity_requirement_type" NOT NULL,
	"metric_name" text,
	"expected_unit" text,
	"minimum_count" integer DEFAULT 1 NOT NULL,
	"instructions" text,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_requirement_activity_position_key" UNIQUE("classroom_activity_id","position"),
	CONSTRAINT "activity_requirement_minimum_count_check" CHECK ("activity_requirement"."minimum_count" >= 1),
	CONSTRAINT "activity_requirement_metric_check" CHECK (("activity_requirement"."requirement_type" = 'measurement') = ("activity_requirement"."metric_name" is not null)),
	CONSTRAINT "activity_requirement_unit_check" CHECK ("activity_requirement"."expected_unit" is null or "activity_requirement"."requirement_type" = 'measurement'),
	CONSTRAINT "activity_requirement_metric_not_blank_check" CHECK ("activity_requirement"."metric_name" is null or btrim("activity_requirement"."metric_name") <> ''),
	CONSTRAINT "activity_requirement_unit_not_blank_check" CHECK ("activity_requirement"."expected_unit" is null or btrim("activity_requirement"."expected_unit") <> '')
);
--> statement-breakpoint
ALTER TABLE "activity_requirement" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "activity_submission" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"classroom_activity_id" uuid NOT NULL,
	"student_user_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"planting_id" uuid,
	"status" "activity_submission_status" DEFAULT 'draft' NOT NULL,
	"submitted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_submission_activity_student_version_key" UNIQUE("classroom_activity_id","student_user_id","version"),
	CONSTRAINT "activity_submission_version_check" CHECK ("activity_submission"."version" >= 1),
	CONSTRAINT "activity_submission_submitted_at_check" CHECK ("activity_submission"."status" = 'draft' or "activity_submission"."submitted_at" is not null)
);
--> statement-breakpoint
ALTER TABLE "activity_submission" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "classroom_activity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"classroom_id" uuid NOT NULL,
	"garden_id" uuid,
	"garden_bed_id" uuid,
	"planting_id" uuid,
	"title" text NOT NULL,
	"instructions" text NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"status" "classroom_activity_status" DEFAULT 'draft' NOT NULL,
	"published_at" timestamp with time zone,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "classroom_activity_one_link_check" CHECK (num_nonnulls("classroom_activity"."garden_id", "classroom_activity"."garden_bed_id", "classroom_activity"."planting_id") <= 1),
	CONSTRAINT "classroom_activity_published_at_check" CHECK (("classroom_activity"."status" = 'draft') = ("classroom_activity"."published_at" is null)),
	CONSTRAINT "classroom_activity_title_not_blank_check" CHECK (btrim("classroom_activity"."title") <> ''),
	CONSTRAINT "classroom_activity_instructions_not_blank_check" CHECK (btrim("classroom_activity"."instructions") <> '')
);
--> statement-breakpoint
ALTER TABLE "classroom_activity" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "activity_requirement" ADD CONSTRAINT "activity_requirement_classroom_activity_id_classroom_activity_id_fk" FOREIGN KEY ("classroom_activity_id") REFERENCES "public"."classroom_activity"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_submission" ADD CONSTRAINT "activity_submission_classroom_activity_id_classroom_activity_id_fk" FOREIGN KEY ("classroom_activity_id") REFERENCES "public"."classroom_activity"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_submission" ADD CONSTRAINT "activity_submission_student_user_id_profile_id_fk" FOREIGN KEY ("student_user_id") REFERENCES "public"."profile"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_submission" ADD CONSTRAINT "activity_submission_planting_id_planting_id_fk" FOREIGN KEY ("planting_id") REFERENCES "public"."planting"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "classroom_activity" ADD CONSTRAINT "classroom_activity_classroom_id_classroom_id_fk" FOREIGN KEY ("classroom_id") REFERENCES "public"."classroom"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "classroom_activity" ADD CONSTRAINT "classroom_activity_garden_id_garden_id_fk" FOREIGN KEY ("garden_id") REFERENCES "public"."garden"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "classroom_activity" ADD CONSTRAINT "classroom_activity_garden_bed_id_garden_bed_id_fk" FOREIGN KEY ("garden_bed_id") REFERENCES "public"."garden_bed"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "classroom_activity" ADD CONSTRAINT "classroom_activity_planting_id_planting_id_fk" FOREIGN KEY ("planting_id") REFERENCES "public"."planting"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "classroom_activity" ADD CONSTRAINT "classroom_activity_created_by_user_id_profile_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."profile"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activity_submission_student_user_id_idx" ON "activity_submission" USING btree ("student_user_id");--> statement-breakpoint
CREATE INDEX "activity_submission_planting_id_idx" ON "activity_submission" USING btree ("planting_id");--> statement-breakpoint
CREATE INDEX "classroom_activity_classroom_id_due_at_idx" ON "classroom_activity" USING btree ("classroom_id","due_at");--> statement-breakpoint
CREATE INDEX "classroom_activity_garden_id_idx" ON "classroom_activity" USING btree ("garden_id");--> statement-breakpoint
CREATE INDEX "classroom_activity_garden_bed_id_idx" ON "classroom_activity" USING btree ("garden_bed_id");--> statement-breakpoint
CREATE INDEX "classroom_activity_planting_id_idx" ON "classroom_activity" USING btree ("planting_id");