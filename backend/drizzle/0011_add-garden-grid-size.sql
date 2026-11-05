ALTER TABLE "garden" ADD COLUMN "grid_rows" integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE "garden" ADD COLUMN "grid_columns" integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE "garden" ADD CONSTRAINT "garden_grid_size_check" CHECK ("garden"."grid_rows" between 1 and 13
        and "garden"."grid_columns" between 1 and 13);