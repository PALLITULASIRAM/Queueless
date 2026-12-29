/*
# Create demo auth users

1. Purpose
   Creates the demo admin and staff accounts in the auth system so their
   profile rows can be seeded. Fixed UUIDs are used so counters and other
   seed data can reference them.

2. Data
   - admin@queueless.app (admin role)
   - staff.hospital / staff.bank / staff.civic / staff.lab / staff.grill /
     staff.care @queueless.app (staff role)
   All demo accounts use the development password "queueless-demo".

3. Security
   - Passwords are stored as bcrypt hashes via pgcrypto, never in plain text.
   - raw_app_meta_data carries the role claim so handle_new_user assigns roles.
   - Generated columns (confirmed_at, identities.email) are omitted.

4. Notes
   - The auth.users trigger created in migration create_profile_and_reconciliation
     auto-inserts matching app_users profile rows.
*/
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at)
SELECT
  '00000000-0000-0000-0000-000000000000', u.uid::uuid, 'authenticated', 'authenticated', u.email,
  extensions.crypt('queueless-demo', extensions.gen_salt('bf')),
  now(),
  jsonb_build_object('provider','email','providers', jsonb_build_array('email'), 'role', u.role),
  jsonb_build_object('full_name', u.full_name),
  now(), now()
FROM (VALUES
  ('aaaaaaaa-0000-0000-0000-0000000000a1','admin@queueless.app','admin','Amelia Rivera'),
  ('aaaaaaaa-0000-0000-0000-0000000000b1','staff.hospital@queueless.app','staff','Grace Otieno'),
  ('aaaaaaaa-0000-0000-0000-0000000000b2','staff.bank@queueless.app','staff','Hana Suzuki'),
  ('aaaaaaaa-0000-0000-0000-0000000000b3','staff.civic@queueless.app','staff','Miguel Santos'),
  ('aaaaaaaa-0000-0000-0000-0000000000b4','staff.lab@queueless.app','staff','Priya Nair'),
  ('aaaaaaaa-0000-0000-0000-0000000000b5','staff.grill@queueless.app','staff','Tom Becker'),
  ('aaaaaaaa-0000-0000-0000-0000000000b6','staff.care@queueless.app','staff','Zoe Chen')
) AS u(uid, email, role, full_name)
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.identities (id, user_id, provider_id, provider, identity_data,
  last_sign_in_at, created_at, updated_at)
SELECT gen_random_uuid(), uid::uuid, 'email', 'email',
  jsonb_build_object('sub', uid, 'email', email, 'email_verified', true),
  now(), now(), now()
FROM (VALUES
  ('aaaaaaaa-0000-0000-0000-0000000000a1','admin@queueless.app'),
  ('aaaaaaaa-0000-0000-0000-0000000000b1','staff.hospital@queueless.app'),
  ('aaaaaaaa-0000-0000-0000-0000000000b2','staff.bank@queueless.app'),
  ('aaaaaaaa-0000-0000-0000-0000000000b3','staff.civic@queueless.app'),
  ('aaaaaaaa-0000-0000-0000-0000000000b4','staff.lab@queueless.app'),
  ('aaaaaaaa-0000-0000-0000-0000000000b5','staff.grill@queueless.app'),
  ('aaaaaaaa-0000-0000-0000-0000000000b6','staff.care@queueless.app')
) AS v(uid, email)
ON CONFLICT DO NOTHING;
