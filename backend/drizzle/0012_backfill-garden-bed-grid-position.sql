-- Custom SQL migration: gives every garden bed a cell in its garden's grid, so that the next
-- migration can make the row and column required.
--
-- A bed that has no cell takes the next free cell of its garden, scanning left to right and then top
-- to bottom, oldest bed first. Beds that already have a cell stay where they are. Cells are only
-- looked for in rows 1 to 13 (the largest grid). A garden whose own rows are all full gets more
-- rows, below, only as many as its beds need. If a garden had more beds than the largest grid has
-- cells, the extra beds would stay empty here and the next migration would stop with an error
-- instead of guessing.
UPDATE "garden_bed" AS bed
SET "grid_row" = free."grid_row", "grid_column" = free."grid_column"
FROM (
  SELECT "id", "garden_id", row_number() OVER (PARTITION BY "garden_id" ORDER BY "created_at", "id") AS place
  FROM "garden_bed"
  WHERE "grid_row" IS NULL
) AS waiting
JOIN (
  SELECT g."id" AS "garden_id", r.n_row AS "grid_row", c.n_col AS "grid_column",
         row_number() OVER (PARTITION BY g."id" ORDER BY r.n_row, c.n_col) AS place
  FROM "garden" g
  CROSS JOIN generate_series(1, 13) AS r(n_row)
  CROSS JOIN LATERAL generate_series(1, g."grid_columns") AS c(n_col)
  WHERE NOT EXISTS (
    SELECT 1 FROM "garden_bed" taken
    WHERE taken."garden_id" = g."id" AND taken."grid_row" = r.n_row AND taken."grid_column" = c.n_col
  )
) AS free ON free."garden_id" = waiting."garden_id" AND free.place = waiting.place
WHERE bed."id" = waiting."id";--> statement-breakpoint
UPDATE "garden" AS g
SET "grid_rows" = needed.rows
FROM (
  SELECT "garden_id", max("grid_row") AS rows FROM "garden_bed" GROUP BY "garden_id"
) AS needed
WHERE needed."garden_id" = g."id" AND needed.rows > g."grid_rows";
