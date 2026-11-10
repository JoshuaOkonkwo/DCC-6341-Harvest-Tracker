-- Custom SQL migration: gives every planting a cell in its bed's grid, so the next migration can make
-- the cell required. The grid moves from beds in a garden to plantings in a bed.
--
-- Plantings fill their bed's grid in the order they were made, left to right and then top to bottom.
-- Unfinished plantings are placed among themselves, and so are completed ones, because only
-- unfinished plantings need a cell of their own: a completed planting keeps its place as history.
-- A bed whose unfinished plantings need more rows than it has gets more, up to 13. More than 169
-- unfinished plantings in one bed would leave the next migration to stop with an error.
UPDATE "planting" AS p
SET "grid_row" = 1 + (placed.place - 1) / bed."grid_columns",
    "grid_column" = 1 + (placed.place - 1) % bed."grid_columns"
FROM (
  SELECT "id", "garden_bed_id",
         row_number() OVER (
           PARTITION BY "garden_bed_id", ("status" = 'completed')
           ORDER BY "created_at", "id"
         ) AS place
  FROM "planting"
) AS placed
JOIN "garden_bed" bed ON bed."id" = placed."garden_bed_id"
WHERE p."id" = placed."id";--> statement-breakpoint
UPDATE "garden_bed" AS bed
SET "grid_rows" = least(needed.rows, 13)
FROM (
  SELECT "garden_bed_id", max("grid_row") AS rows
  FROM "planting"
  WHERE "status" <> 'completed'
  GROUP BY "garden_bed_id"
) AS needed
WHERE needed."garden_bed_id" = bed."id" AND needed.rows > bed."grid_rows";--> statement-breakpoint
UPDATE "planting" AS p
SET "grid_row" = least(p."grid_row", bed."grid_rows")
FROM "garden_bed" bed
WHERE bed."id" = p."garden_bed_id" AND p."status" = 'completed' AND p."grid_row" > bed."grid_rows";
