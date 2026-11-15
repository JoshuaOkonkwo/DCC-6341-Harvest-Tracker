CREATE TYPE "public"."crop_category" AS ENUM('leafy_green', 'fruiting', 'root');--> statement-breakpoint
CREATE TYPE "public"."planting_method" AS ENUM('seed', 'transplant');--> statement-breakpoint
CREATE TYPE "public"."growth_stage" AS ENUM('planted', 'sprouted', 'true_leaves', 'growing', 'flowering', 'fruiting', 'first_harvest', 'continued_harvest', 'crop_completed');--> statement-breakpoint
CREATE TABLE "milestone" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"planting_id" uuid NOT NULL,
	"stage" "growth_stage" NOT NULL,
	"reached_at" timestamp with time zone NOT NULL,
	"recorded_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "milestone_planting_id_stage_unique" UNIQUE("planting_id","stage")
);
--> statement-breakpoint
ALTER TABLE "milestone" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "milestone_view" (
	"milestone_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "milestone_view_milestone_id_user_id_pk" PRIMARY KEY("milestone_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "milestone_view" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "planting" ADD COLUMN "crop_category" "crop_category" DEFAULT 'fruiting' NOT NULL;--> statement-breakpoint
ALTER TABLE "planting" ADD COLUMN "planting_method" "planting_method" DEFAULT 'seed' NOT NULL;--> statement-breakpoint
ALTER TABLE "milestone" ADD CONSTRAINT "milestone_planting_id_planting_id_fk" FOREIGN KEY ("planting_id") REFERENCES "public"."planting"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "milestone" ADD CONSTRAINT "milestone_recorded_by_user_id_profile_id_fk" FOREIGN KEY ("recorded_by_user_id") REFERENCES "public"."profile"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "milestone_view" ADD CONSTRAINT "milestone_view_milestone_id_milestone_id_fk" FOREIGN KEY ("milestone_id") REFERENCES "public"."milestone"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "milestone_view" ADD CONSTRAINT "milestone_view_user_id_profile_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "milestone_view_user_id_idx" ON "milestone_view" USING btree ("user_id");