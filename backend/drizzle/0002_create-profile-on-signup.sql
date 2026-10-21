-- Create a profile row whenever Supabase Auth creates a user, in the same transaction.
-- The app passes the names as user metadata in signUp(); a signup without both names is rejected.
-- SECURITY DEFINER runs as the function owner so Auth can insert into profile despite RLS.
CREATE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_first_name text := btrim(NEW.raw_user_meta_data ->> 'first_name');
  v_last_name text := btrim(NEW.raw_user_meta_data ->> 'last_name');
BEGIN
  IF coalesce(v_first_name, '') = '' OR coalesce(v_last_name, '') = '' THEN
    RAISE EXCEPTION 'first_name and last_name are required';
  END IF;

  INSERT INTO public.profile (id, first_name, last_name)
  VALUES (NEW.id, v_first_name, v_last_name);

  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
