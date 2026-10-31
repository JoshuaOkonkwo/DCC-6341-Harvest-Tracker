-- Custom SQL migration file, put your code below! --
INSERT INTO capability (key, description) VALUES
  ('view', 'See a garden and everything in it'),
  ('edit_garden', 'Edit a garden''s details'),
  ('create_bed', 'Add garden beds to a garden'),
  ('edit_bed', 'Edit or delete garden beds'),
  ('create_planting', 'Add plantings to a bed'),
  ('edit_planting', 'Edit or delete plantings'),
  ('add_observation', 'Record growth observations'),
  ('add_milestone', 'Record growth milestones'),
  ('add_harvest', 'Record harvests'),
  ('upload_photo', 'Upload photos'),
  ('manage_members', 'Invite, remove, and change the role of organization members'),
  ('manage_roles', 'Create and edit roles'),
  ('manage_permissions', 'Change which gardens a member can access'),
  ('manage_classrooms', 'Create and manage classrooms'),
  ('create_activity', 'Create classroom activities'),
  ('manage_classroom_files', 'Manage classroom files'),
  ('review_submissions', 'Review student submissions'),
  ('submit_activity', 'Submit work for a classroom activity')
ON CONFLICT (key) DO NOTHING;
--> statement-breakpoint
-- Manager already exists (0004). The rest are added here, then every built-in role gets its capabilities.
INSERT INTO resource_role (name, description, is_membership_role) VALUES
  ('Member', 'Can view the organization''s gardens', true),
  ('Educator', 'Manager capabilities plus classroom management', true),
  ('Student', 'Takes part in classroom activities', true),
  ('Viewer', 'Access level that can only view', false),
  ('Contributor', 'Access level that can view and record observations, milestones, harvests, and photos', false)
ON CONFLICT (name) WHERE organization_id IS NULL DO NOTHING;
--> statement-breakpoint
INSERT INTO role_capability (resource_role_id, capability_id)
SELECT r.id, c.id
FROM (VALUES
  ('Manager', ARRAY[
    'view', 'edit_garden', 'create_bed', 'edit_bed', 'create_planting', 'edit_planting',
    'add_observation', 'add_milestone', 'add_harvest', 'upload_photo',
    'manage_members', 'manage_roles', 'manage_permissions']),
  ('Educator', ARRAY[
    'view', 'edit_garden', 'create_bed', 'edit_bed', 'create_planting', 'edit_planting',
    'add_observation', 'add_milestone', 'add_harvest', 'upload_photo',
    'manage_members', 'manage_roles', 'manage_permissions',
    'manage_classrooms', 'create_activity', 'manage_classroom_files', 'review_submissions']),
  ('Member', ARRAY['view']),
  ('Viewer', ARRAY['view']),
  ('Contributor', ARRAY['view', 'add_observation', 'add_milestone', 'add_harvest', 'upload_photo']),
  ('Student', ARRAY['submit_activity'])
) AS m(role_name, capability_keys)
CROSS JOIN LATERAL unnest(m.capability_keys) AS k(capability_key)
JOIN resource_role r ON r.name = m.role_name AND r.organization_id IS NULL
JOIN capability c ON c.key = k.capability_key
ON CONFLICT DO NOTHING;
