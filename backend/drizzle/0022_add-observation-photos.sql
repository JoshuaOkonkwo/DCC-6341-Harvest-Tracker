ALTER TABLE "photo" ALTER COLUMN "planting_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "photo" ADD COLUMN "growth_observation_id" uuid;--> statement-breakpoint
ALTER TABLE "photo" ADD CONSTRAINT "photo_growth_observation_id_growth_observation_id_fk" FOREIGN KEY ("growth_observation_id") REFERENCES "public"."growth_observation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "photo_growth_observation_id_idx" ON "photo" USING btree ("growth_observation_id");--> statement-breakpoint
ALTER TABLE "photo" ADD CONSTRAINT "photo_one_parent_check" CHECK (("photo"."planting_id" is null) <> ("photo"."growth_observation_id" is null));