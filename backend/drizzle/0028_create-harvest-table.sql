CREATE TABLE "harvest" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"planting_id" uuid NOT NULL,
	"harvested_at" timestamp with time zone NOT NULL,
	"yield_quantity" numeric NOT NULL,
	"yield_unit" text NOT NULL,
	"destination" text,
	"notes" text,
	"recorded_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "harvest_yield_quantity_positive_check" CHECK ("harvest"."yield_quantity" > 0),
	CONSTRAINT "harvest_yield_unit_not_blank_check" CHECK (btrim("harvest"."yield_unit") <> '')
);
--> statement-breakpoint
ALTER TABLE "harvest" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "photo" DROP CONSTRAINT "photo_one_parent_check";--> statement-breakpoint
ALTER TABLE "photo" ADD COLUMN "harvest_id" uuid;--> statement-breakpoint
ALTER TABLE "harvest" ADD CONSTRAINT "harvest_planting_id_planting_id_fk" FOREIGN KEY ("planting_id") REFERENCES "public"."planting"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "harvest" ADD CONSTRAINT "harvest_recorded_by_user_id_profile_id_fk" FOREIGN KEY ("recorded_by_user_id") REFERENCES "public"."profile"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "harvest_planting_id_harvested_at_idx" ON "harvest" USING btree ("planting_id","harvested_at");--> statement-breakpoint
ALTER TABLE "photo" ADD CONSTRAINT "photo_harvest_id_harvest_id_fk" FOREIGN KEY ("harvest_id") REFERENCES "public"."harvest"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "photo_harvest_id_idx" ON "photo" USING btree ("harvest_id");--> statement-breakpoint
ALTER TABLE "photo" ADD CONSTRAINT "photo_one_parent_check" CHECK (num_nonnulls("photo"."planting_id", "photo"."growth_observation_id", "photo"."harvest_id") = 1);