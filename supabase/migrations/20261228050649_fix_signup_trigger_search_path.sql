/*
# Fix signup trigger search_path and repair demo identity rows

1. Purpose
   - handle_new_user() referenced app_users with an unqualified name. The
     Supabase auth service (supabase_auth_admin) runs with an empty
     search_path, so the trigger failed on every real API signup, producing
     "Database error saving new user" (500). The function now pins
     SET search_path so it works from any session.
   - Demo users were seeded with provider_id='email', which collides with the
     global unique index on (provider_id, provider) — only one such row can
     exist. GoTrue's convention is provider_id = user id, so existing rows are
     updated to that convention and missing identity rows are inserted.

2. Changes
   - handle_new_user(): SET search_path = public, extensions.
   - auth.identities: update existing 'email' rows to provider_id = user_id,
     insert identity rows for demo users that lack one.

3. Security
   - No application RLS or grant changes.
*/
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  INSERT INTO app_users (id, email, full_name, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    COALESCE(NEW.raw_app_meta_data->>'role', 'customer')
  );
  RETURN NEW;
END;
$$;

UPDATE auth.identities
SET provider_id = user_id::text,
    identity_data = jsonb_build_object('sub', user_id::text, 'email',
      identity_data->>'email', 'email_verified', true)
WHERE provider = 'email' AND provider_id = 'email';

INSERT INTO auth.identities (id, user_id, provider_id, provider, identity_data,
  last_sign_in_at, created_at, updated_at)
SELECT gen_random_uuid(), u.id, u.id::text, 'email',
  jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
  now(), now(), now()
FROM auth.users u
WHERE NOT EXISTS (
  SELECT 1 FROM auth.identities i WHERE i.user_id = u.id AND i.provider = 'email'
);
