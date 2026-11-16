-- Custom SQL migration: every planting has reached the planted stage, on its planting date, and a
-- completed one has also reached crop_completed, when it ended. Both are credited to whoever added
-- the planting. Plantings that existed before growth stages were test data, so these milestones get
-- no views and pop up like any other.
INSERT INTO "milestone" ("planting_id", "stage", "reached_at", "recorded_by_user_id")
SELECT "id", 'planted', "planted_at", "created_by_user_id"
FROM "planting"
ON CONFLICT ("planting_id", "stage") DO NOTHING;--> statement-breakpoint
INSERT INTO "milestone" ("planting_id", "stage", "reached_at", "recorded_by_user_id")
SELECT "id", 'crop_completed', "ended_at", "created_by_user_id"
FROM "planting"
WHERE "status" = 'completed'
ON CONFLICT ("planting_id", "stage") DO NOTHING;
