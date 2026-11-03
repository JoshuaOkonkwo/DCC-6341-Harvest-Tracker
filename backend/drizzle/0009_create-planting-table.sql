CREATE TYPE "public"."planting_status" AS ENUM('planned', 'active', 'completed');--> statement-breakpoint
CREATE TABLE "planting" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"garden_bed_id" uuid NOT NULL,
	"crop_name" text NOT NULL,
	"variety" text,
	"planted_at" timestamp with time zone NOT NULL,
	"initial_quantity" numeric NOT NULL,
	"initial_quantity_unit" text NOT NULL,
	"expected_harvest_at" timestamp with time zone,
	"expected_yield_quantity" numeric,
	"expected_yield_unit" text,
	"status" "planting_status" DEFAULT 'active' NOT NULL,
	"ended_at" timestamp with time zone,
	"notes" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "planting_initial_quantity_positive_check" CHECK ("planting"."initial_quantity" > 0),
	CONSTRAINT "planting_expected_yield_check" CHECK (("planting"."expected_yield_quantity" is null and "planting"."expected_yield_unit" is null)
        or ("planting"."expected_yield_quantity" is not null and "planting"."expected_yield_quantity" > 0
          and "planting"."expected_yield_unit" is not null)),
	CONSTRAINT "planting_ended_at_check" CHECK (("planting"."status" = 'completed') = ("planting"."ended_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "planting" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "planting" ADD CONSTRAINT "planting_garden_bed_id_garden_bed_id_fk" FOREIGN KEY ("garden_bed_id") REFERENCES "public"."garden_bed"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planting" ADD CONSTRAINT "planting_created_by_user_id_profile_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."profile"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "planting_garden_bed_id_idx" ON "planting" USING btree ("garden_bed_id");