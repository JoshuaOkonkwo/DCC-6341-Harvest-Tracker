-- Private bucket for planting, observation, and harvest photos.
-- Files are only accessed through short-lived signed URLs issued by the API.
INSERT INTO storage.buckets (id, name, public, allowed_mime_types)
VALUES ('photos', 'photos', false, ARRAY['image/jpeg', 'image/png'])
ON CONFLICT (id) DO NOTHING;
