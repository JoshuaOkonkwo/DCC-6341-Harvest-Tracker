-- Custom SQL migration: fixed roles and organization owners.
--
-- * An active creator becomes the owner. If they left, the earliest active Manager/Educator does,
--   and if there's none, the creator anyway.
-- * Viewer and Contributor become roles a member can hold, alongside Manager. Educational
--   organizations use Educator, Student, and Viewer.
-- * Member goes. Its members become Contributors in standard organizations and Viewers in
--   educational ones, where Contributor isn't offered. Member could only view, so a Viewer override
--   replaces a Member one. Educational organizations' Managers become Educators.
-- * Ranks decide who can manage whom: Manager and Educator 3, Contributor and Student 2, Viewer 1.
-- * Two new capabilities split off from manage_members: create_garden and manage_organization.
UPDATE "organization" AS o
SET "owner_user_id" = CASE
  WHEN EXISTS (
    SELECT 1 FROM "organization_membership" m
    WHERE m."organization_id" = o."id"
      AND m."user_id" = o."created_by_user_id" AND m."status" = 'active'
  ) THEN o."created_by_user_id"
  -- With no active Manager or Educator either, the creator stays owner, so the owner is never null
  -- (0018 makes it required).
  ELSE COALESCE((
    SELECT m."user_id"
    FROM "organization_membership" m
    JOIN "resource_role" r ON r."id" = m."resource_role_id"
    WHERE m."organization_id" = o."id" AND m."status" = 'active'
      AND r."organization_id" IS NULL AND r."name" IN ('Manager', 'Educator')
    ORDER BY m."created_at", m."id"
    LIMIT 1
  ), o."created_by_user_id")
END
WHERE o."owner_user_id" IS NULL;--> statement-breakpoint
INSERT INTO "capability" ("key", "description") VALUES
  ('create_garden', 'Create gardens for the organization'),
  ('manage_organization', 'Change the organization''s settings')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
UPDATE "resource_role" SET
  "is_membership_role" = true,
  "rank" = CASE "name"
    WHEN 'Manager' THEN 3
    WHEN 'Educator' THEN 3
    WHEN 'Contributor' THEN 2
    WHEN 'Student' THEN 2
    WHEN 'Viewer' THEN 1
    ELSE "rank"
  END,
  "description" = CASE "name"
    WHEN 'Manager' THEN 'Runs the organization: members, invites, gardens, and settings'
    WHEN 'Educator' THEN 'Runs the organization and its classrooms'
    WHEN 'Contributor' THEN 'Can view gardens and add or change beds, plantings, and records'
    WHEN 'Student' THEN 'Takes part in classroom activities'
    WHEN 'Viewer' THEN 'Can view the organization''s gardens'
    ELSE "description"
  END
WHERE "organization_id" IS NULL AND "name" IN ('Manager', 'Educator', 'Contributor', 'Student', 'Viewer');--> statement-breakpoint
INSERT INTO "role_capability" ("resource_role_id", "capability_id")
SELECT r."id", c."id"
FROM (VALUES
  ('Contributor', ARRAY['create_bed', 'edit_bed', 'create_planting', 'edit_planting']),
  ('Manager', ARRAY['create_garden', 'manage_organization']),
  ('Educator', ARRAY['create_garden', 'manage_organization'])
) AS m(role_name, capability_keys)
CROSS JOIN LATERAL unnest(m.capability_keys) AS k(capability_key)
JOIN "resource_role" r ON r."name" = m.role_name AND r."organization_id" IS NULL
JOIN "capability" c ON c."key" = k.capability_key
ON CONFLICT DO NOTHING;--> statement-breakpoint
-- Memberships and invites: Member and educational Managers move to their new roles.
UPDATE "organization_membership" AS m
SET "resource_role_id" = target."id"
FROM "organization" o, "resource_role" held_role, "resource_role" target
WHERE o."id" = m."organization_id"
  AND held_role."id" = m."resource_role_id"
  AND target."organization_id" IS NULL
  AND target."name" = CASE
    WHEN held_role."name" = 'Member' AND o."organization_type" = 'standard' THEN 'Contributor'
    WHEN held_role."name" = 'Member' AND o."organization_type" = 'educational' THEN 'Viewer'
    WHEN held_role."name" = 'Manager' AND o."organization_type" = 'educational' THEN 'Educator'
  END;--> statement-breakpoint
UPDATE "organization_invite" AS i
SET "resource_role_id" = target."id"
FROM "organization" o, "resource_role" held_role, "resource_role" target
WHERE o."id" = i."organization_id"
  AND held_role."id" = i."resource_role_id"
  AND target."organization_id" IS NULL
  AND target."name" = CASE
    WHEN held_role."name" = 'Member' AND o."organization_type" = 'standard' THEN 'Contributor'
    WHEN held_role."name" = 'Member' AND o."organization_type" = 'educational' THEN 'Viewer'
    WHEN held_role."name" = 'Manager' AND o."organization_type" = 'educational' THEN 'Educator'
  END;--> statement-breakpoint
UPDATE "garden_permission"
SET "resource_role_id" = (SELECT "id" FROM "resource_role" WHERE "name" = 'Viewer' AND "organization_id" IS NULL)
WHERE "resource_role_id" = (SELECT "id" FROM "resource_role" WHERE "name" = 'Member' AND "organization_id" IS NULL);--> statement-breakpoint
DELETE FROM "resource_role" WHERE "name" = 'Member' AND "organization_id" IS NULL;
