ALTER TABLE "garden_bed" ADD COLUMN "grid_row" integer;--> statement-breakpoint
ALTER TABLE "garden_bed" ADD COLUMN "grid_column" integer;--> statement-breakpoint
ALTER TABLE "garden_bed" ADD CONSTRAINT "garden_bed_garden_grid_position_unique" UNIQUE("garden_id","grid_row","grid_column");--> statement-breakpoint
ALTER TABLE "garden_bed" ADD CONSTRAINT "garden_bed_grid_position_check" CHECK (("garden_bed"."grid_row" is null and "garden_bed"."grid_column" is null)
        or ("garden_bed"."grid_row" is not null and "garden_bed"."grid_column" is not null
          and "garden_bed"."grid_row" >= 1 and "garden_bed"."grid_column" >= 1));