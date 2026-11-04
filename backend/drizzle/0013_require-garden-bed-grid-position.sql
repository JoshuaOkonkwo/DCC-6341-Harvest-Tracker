ALTER TABLE "garden_bed" DROP CONSTRAINT "garden_bed_grid_position_check";--> statement-breakpoint
ALTER TABLE "garden_bed" ALTER COLUMN "grid_row" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "garden_bed" ALTER COLUMN "grid_column" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "garden_bed" ADD CONSTRAINT "garden_bed_grid_position_check" CHECK ("garden_bed"."grid_row" >= 1 and "garden_bed"."grid_column" >= 1);