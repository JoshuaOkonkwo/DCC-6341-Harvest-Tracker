-- Custom SQL migration: who can take part in an organization's discussion board.
--
-- Every active member can read the board. post_discussion writes posts and replies, and edits your
-- own; Managers and Contributors hold it, Viewers don't. moderate_discussion deletes anyone's post or
-- reply; Managers hold it. The owner holds every capability, as always.
INSERT INTO "capability" ("key", "description") VALUES
  ('post_discussion', 'Write posts and replies on the organization''s discussion board'),
  ('moderate_discussion', 'Delete anyone''s posts and replies on the discussion board')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
INSERT INTO "role_capability" ("resource_role_id", "capability_id")
SELECT r."id", c."id"
FROM (VALUES
  ('Manager', ARRAY['post_discussion', 'moderate_discussion']),
  ('Contributor', ARRAY['post_discussion'])
) AS m(role_name, capability_keys)
CROSS JOIN LATERAL unnest(m.capability_keys) AS k(capability_key)
JOIN "resource_role" r ON r."name" = m.role_name AND r."organization_id" IS NULL
JOIN "capability" c ON c."key" = k.capability_key
ON CONFLICT DO NOTHING;
