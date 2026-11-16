-- Custom SQL migration: one set of roles for every organization.
--
-- Educational organizations used Educator, Student, and Viewer. From now on every organization uses
-- Manager, Contributor, and Viewer, and being educational only turns classes on. In a class, a
-- person is an educator or a student, which is their place in the class, not a role.
-- * Educator becomes Manager: an Educator already had every Manager capability.
-- * Student becomes Viewer: Students couldn't see gardens, and Viewers can.
-- * Garden role overrides follow their role. A garden with an override for both Student and Viewer
--   keeps the Viewer one, which already applied to people who were Viewers.
-- * New capability teach_classes: being a class's educator, and seeing every class. Managers and
--   Contributors get it. Managers also get manage_classrooms: creating and deleting classes,
--   choosing their educators, and giving them gardens.
-- * Educator and Student go. Garden permissions and garden access levels only ever hold Viewer or
--   Contributor, so nothing else points at them. If something did, the restrict foreign keys would
--   stop this migration rather than lose it.
DELETE FROM "garden_role_override" AS s
USING "resource_role" student, "resource_role" viewer, "garden_role_override" v
WHERE student."id" = s."resource_role_id"
  AND student."name" = 'Student' AND student."organization_id" IS NULL
  AND viewer."name" = 'Viewer' AND viewer."organization_id" IS NULL
  AND v."garden_id" = s."garden_id" AND v."resource_role_id" = viewer."id";--> statement-breakpoint
UPDATE "organization_membership" AS m
SET "resource_role_id" = target."id"
FROM "resource_role" held_role, "resource_role" target
WHERE held_role."id" = m."resource_role_id" AND held_role."organization_id" IS NULL
  AND target."organization_id" IS NULL
  AND target."name" = CASE held_role."name" WHEN 'Educator' THEN 'Manager' WHEN 'Student' THEN 'Viewer' END;--> statement-breakpoint
UPDATE "organization_invite" AS i
SET "resource_role_id" = target."id"
FROM "resource_role" held_role, "resource_role" target
WHERE held_role."id" = i."resource_role_id" AND held_role."organization_id" IS NULL
  AND target."organization_id" IS NULL
  AND target."name" = CASE held_role."name" WHEN 'Educator' THEN 'Manager' WHEN 'Student' THEN 'Viewer' END;--> statement-breakpoint
UPDATE "garden_role_override" AS o
SET "resource_role_id" = target."id"
FROM "resource_role" held_role, "resource_role" target
WHERE held_role."id" = o."resource_role_id" AND held_role."organization_id" IS NULL
  AND target."organization_id" IS NULL
  AND target."name" = CASE held_role."name" WHEN 'Educator' THEN 'Manager' WHEN 'Student' THEN 'Viewer' END;--> statement-breakpoint
INSERT INTO "capability" ("key", "description") VALUES
  ('teach_classes', 'Be an educator of a class, and see every class')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
INSERT INTO "role_capability" ("resource_role_id", "capability_id")
SELECT r."id", c."id"
FROM (VALUES
  ('Manager', ARRAY['manage_classrooms', 'teach_classes']),
  ('Contributor', ARRAY['teach_classes'])
) AS m(role_name, capability_keys)
CROSS JOIN LATERAL unnest(m.capability_keys) AS k(capability_key)
JOIN "resource_role" r ON r."name" = m.role_name AND r."organization_id" IS NULL
JOIN "capability" c ON c."key" = k.capability_key
ON CONFLICT DO NOTHING;--> statement-breakpoint
DELETE FROM "resource_role"
WHERE "name" IN ('Educator', 'Student') AND "organization_id" IS NULL;
