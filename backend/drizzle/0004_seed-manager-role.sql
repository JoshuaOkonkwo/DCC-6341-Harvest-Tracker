-- Custom SQL migration file, put your code below! --
INSERT INTO resource_role (name, description, is_membership_role)
VALUES ('Manager', 'Full control of an organization', true)
ON CONFLICT (name) WHERE organization_id IS NULL DO NOTHING;