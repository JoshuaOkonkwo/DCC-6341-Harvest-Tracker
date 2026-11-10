CREATE TABLE "growth_observation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"planting_id" uuid NOT NULL,
	"observed_at" timestamp with time zone NOT NULL,
	"notes" text,
	"recorded_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "growth_observation" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "observation_measurement" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"growth_observation_id" uuid NOT NULL,
	"metric_name" text NOT NULL,
	"value" numeric NOT NULL,
	"unit" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "observation_measurement_value_non_negative_check" CHECK ("observation_measurement"."value" >= 0),
	CONSTRAINT "observation_measurement_metric_name_not_blank_check" CHECK (btrim("observation_measurement"."metric_name") <> ''),
	CONSTRAINT "observation_measurement_unit_not_blank_check" CHECK (btrim("observation_measurement"."unit") <> '')
);
--> statement-breakpoint
ALTER TABLE "observation_measurement" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "growth_observation" ADD CONSTRAINT "growth_observation_planting_id_planting_id_fk" FOREIGN KEY ("planting_id") REFERENCES "public"."planting"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "growth_observation" ADD CONSTRAINT "growth_observation_recorded_by_user_id_profile_id_fk" FOREIGN KEY ("recorded_by_user_id") REFERENCES "public"."profile"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "observation_measurement" ADD CONSTRAINT "observation_measurement_growth_observation_id_fk" FOREIGN KEY ("growth_observation_id") REFERENCES "public"."growth_observation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "growth_observation_planting_id_observed_at_idx" ON "growth_observation" USING btree ("planting_id","observed_at");--> statement-breakpoint
CREATE INDEX "observation_measurement_growth_observation_id_idx" ON "observation_measurement" USING btree ("growth_observation_id");