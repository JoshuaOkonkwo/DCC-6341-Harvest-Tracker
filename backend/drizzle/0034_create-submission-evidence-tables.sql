CREATE TYPE "public"."submission_evidence_kind" AS ENUM('photo', 'document');--> statement-breakpoint
CREATE TABLE "submission_evidence" (
	"activity_submission_id" uuid NOT NULL,
	"stored_file_id" uuid NOT NULL,
	"evidence_kind" "submission_evidence_kind" NOT NULL,
	"caption" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "submission_evidence_activity_submission_id_stored_file_id_pk" PRIMARY KEY("activity_submission_id","stored_file_id"),
	CONSTRAINT "submission_evidence_caption_not_blank_check" CHECK ("submission_evidence"."caption" is null or btrim("submission_evidence"."caption") <> '')
);
--> statement-breakpoint
ALTER TABLE "submission_evidence" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "submission_observation" (
	"activity_submission_id" uuid NOT NULL,
	"growth_observation_id" uuid NOT NULL,
	CONSTRAINT "submission_observation_activity_submission_id_growth_observation_id_pk" PRIMARY KEY("activity_submission_id","growth_observation_id")
);
--> statement-breakpoint
ALTER TABLE "submission_observation" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "submission_evidence" ADD CONSTRAINT "submission_evidence_activity_submission_id_activity_submission_id_fk" FOREIGN KEY ("activity_submission_id") REFERENCES "public"."activity_submission"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission_evidence" ADD CONSTRAINT "submission_evidence_stored_file_id_stored_file_id_fk" FOREIGN KEY ("stored_file_id") REFERENCES "public"."stored_file"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission_observation" ADD CONSTRAINT "submission_observation_activity_submission_id_activity_submission_id_fk" FOREIGN KEY ("activity_submission_id") REFERENCES "public"."activity_submission"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission_observation" ADD CONSTRAINT "submission_observation_growth_observation_id_growth_observation_id_fk" FOREIGN KEY ("growth_observation_id") REFERENCES "public"."growth_observation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "submission_evidence_stored_file_id_idx" ON "submission_evidence" USING btree ("stored_file_id");--> statement-breakpoint
CREATE INDEX "submission_observation_growth_observation_id_idx" ON "submission_observation" USING btree ("growth_observation_id");--> statement-breakpoint
CREATE INDEX "activity_submission_activity_status_idx" ON "activity_submission" USING btree ("classroom_activity_id","status","student_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "activity_submission_one_draft_idx" ON "activity_submission" USING btree ("classroom_activity_id","student_user_id") WHERE "activity_submission"."status" = 'draft';