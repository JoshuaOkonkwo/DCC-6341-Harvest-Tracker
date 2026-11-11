ALTER TABLE "garden_bed" ADD COLUMN "grid_rows" integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE "garden_bed" ADD COLUMN "grid_columns" integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE "planting" ADD COLUMN "grid_row" integer;--> statement-breakpoint
ALTER TABLE "planting" ADD COLUMN "grid_column" integer;--> statement-breakpoint
ALTER TABLE "garden_bed" ADD CONSTRAINT "garden_bed_grid_size_check" CHECK ("garden_bed"."grid_rows" between 1 and 13
        and "garden_bed"."grid_columns" between 1 and 13);