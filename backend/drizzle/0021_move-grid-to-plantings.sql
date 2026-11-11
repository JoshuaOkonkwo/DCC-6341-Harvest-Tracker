ALTER TABLE "garden_bed" DROP CONSTRAINT "garden_bed_garden_grid_position_unique";--> statement-breakpoint
ALTER TABLE "garden" DROP CONSTRAINT "garden_grid_size_check";--> statement-breakpoint
ALTER TABLE "garden_bed" DROP CONSTRAINT "garden_bed_grid_position_check";--> statement-breakpoint
ALTER TABLE "planting" ALTER COLUMN "grid_row" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "planting" ALTER COLUMN "grid_column" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "planting_grid_position_unique" ON "planting" USING btree ("garden_bed_id","grid_row","grid_column") WHERE "planting"."status" <> 'completed';--> statement-breakpoint
ALTER TABLE "garden" DROP COLUMN "grid_rows";--> statement-breakpoint
ALTER TABLE "garden" DROP COLUMN "grid_columns";--> statement-breakpoint
ALTER TABLE "garden_bed" DROP COLUMN "grid_row";--> statement-breakpoint
ALTER TABLE "garden_bed" DROP COLUMN "grid_column";--> statement-breakpoint
ALTER TABLE "planting" ADD CONSTRAINT "planting_grid_position_check" CHECK ("planting"."grid_row" >= 1 and "planting"."grid_column" >= 1);