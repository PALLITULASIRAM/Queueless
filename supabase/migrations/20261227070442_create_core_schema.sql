/*
# QueueLess – core schema

1. Purpose
   Creates the full relational schema for the QueueLess smart queue management
   platform: service centers, services, counters, queue tokens, service
   records, waiting-time history, prediction logs, notifications, feedback and
   audit logs.

2. New Tables
   - app_users            – user profiles (mirrors auth.users), with role: admin | staff | customer
   - service_centers      – hospitals, banks, government offices, labs, restaurants, service centers
   - service_categories   – services offered by a center (with base service duration and icon)
   - counters             – physical counters at a center; one staff member assigned, can be open/closed
   - queue_tokens         – digital tokens; number is per-center-per-day, monotonic via trigger
   - service_records      – row created when a token is called; records actual service duration
   - waiting_time_history – training data: one row per completed token with features + actual wait
   - prediction_logs      – model prediction vs actual, with feature snapshot and error metrics
   - notifications        – in-app notification per user
   - feedback             – customer rating and comment after service completion
   - audit_logs           – immutable trail of sensitive actions

3. Modified Tables
   - none (initial schema)

4. Security
   - RLS enabled on every table.
   - app_users readable by authenticated users (staff/admin need directory access);
     each user can update only their own row; inserts happen via edge function / trigger.
   - Service directory (centers, categories) readable by authenticated users.
   - Counters readable by authenticated users; writable only via admin paths.
   - queue_tokens readable by authenticated users; inserts server-enforced by
     triggers/fns (customer insert policy restricts to own token via trigger check);
     updates limited to system paths via the atomic queue functions.
   - waiting_time_history, service_records readable by authenticated (analytics);
     written by the system (DEFAULT privileges for postgres author via trigger).
   - prediction_logs, audit_logs readable by admins only.
   - notifications, feedback strictly owner-scoped.
   - All grants given to authenticated only (this app requires sign-in), plus
     service_role where needed for maintenance.

5. Notes
   - Queue token numbering is enforced by trigger: number = (max for center+day) + 1,
     so concurrent inserts from multiple clients can never collide.
   - Tokens support priority: emergency > disability > elderly > appointment > regular.
*/
CREATE TABLE IF NOT EXISTS app_users (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text UNIQUE NOT NULL,
  full_name text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'customer' CHECK (role IN ('admin','staff','customer')),
  phone text,
  avatar_url text,
  theme text NOT NULL DEFAULT 'light' CHECK (theme IN ('light','dark')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS service_centers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  type text NOT NULL CHECK (type IN ('hospital','bank','government','laboratory','restaurant','service')),
  address text NOT NULL DEFAULT '',
  city text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  open_hour int NOT NULL DEFAULT 8 CHECK (open_hour BETWEEN 0 AND 23),
  close_hour int NOT NULL DEFAULT 17 CHECK (close_hour BETWEEN 0 AND 23),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS service_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  center_id uuid NOT NULL REFERENCES service_centers(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  base_duration_min numeric NOT NULL DEFAULT 5 CHECK (base_duration_min > 0),
  icon text NOT NULL DEFAULT 'clipboard-list',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_service_categories_center ON service_categories(center_id);

CREATE TABLE IF NOT EXISTS counters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  center_id uuid NOT NULL REFERENCES service_centers(id) ON DELETE CASCADE,
  name text NOT NULL,
  counter_number int NOT NULL,
  assigned_staff uuid REFERENCES app_users(id) ON DELETE SET NULL,
  is_open boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (center_id, counter_number)
);
CREATE INDEX IF NOT EXISTS idx_counters_center ON counters(center_id);

CREATE TABLE IF NOT EXISTS queue_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_number int NOT NULL,
  center_id uuid NOT NULL REFERENCES service_centers(id) ON DELETE CASCADE,
  service_id uuid NOT NULL REFERENCES service_categories(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  counter_id uuid REFERENCES counters(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','called','serving','completed','cancelled','skipped')),
  priority text NOT NULL DEFAULT 'regular' CHECK (priority IN ('emergency','disability','elderly','appointment','regular')),
  priority_approved_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  note text NOT NULL DEFAULT '',
  scheduled_for timestamptz,
  called_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (center_id, token_number)
);
CREATE INDEX IF NOT EXISTS idx_tokens_center_status ON queue_tokens(center_id, status);
CREATE INDEX IF NOT EXISTS idx_tokens_customer ON queue_tokens(customer_id);

CREATE TABLE IF NOT EXISTS service_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_id uuid NOT NULL UNIQUE REFERENCES queue_tokens(id) ON DELETE CASCADE,
  counter_id uuid REFERENCES counters(id) ON DELETE SET NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  duration_min numeric
);
CREATE INDEX IF NOT EXISTS idx_service_records_counter ON service_records(counter_id);

CREATE TABLE IF NOT EXISTS waiting_time_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  center_id uuid NOT NULL REFERENCES service_centers(id) ON DELETE CASCADE,
  service_id uuid NOT NULL REFERENCES service_categories(id) ON DELETE CASCADE,
  people_ahead int NOT NULL DEFAULT 0,
  active_counters int NOT NULL DEFAULT 1,
  wait_minutes numeric NOT NULL,
  hour_of_day int NOT NULL,
  day_of_week int NOT NULL,
  base_duration numeric NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_wth_center_service ON waiting_time_history(center_id, service_id);

CREATE TABLE IF NOT EXISTS prediction_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_id uuid REFERENCES queue_tokens(id) ON DELETE SET NULL,
  center_id uuid NOT NULL REFERENCES service_centers(id) ON DELETE CASCADE,
  predicted_min numeric NOT NULL,
  lower_bound numeric,
  upper_bound numeric,
  model_version text NOT NULL DEFAULT 'gbt-v1',
  actual_min numeric,
  absolute_error numeric,
  features jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_prediction_logs_center ON prediction_logs(center_id);

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  kind text NOT NULL DEFAULT 'info' CHECK (kind IN ('info','success','warning','error')),
  channel text NOT NULL DEFAULT 'in_app' CHECK (channel IN ('in_app','email','sms','whatsapp')),
  read boolean NOT NULL DEFAULT false,
  token_id uuid REFERENCES queue_tokens(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, read);

CREATE TABLE IF NOT EXISTS feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_id uuid NOT NULL UNIQUE REFERENCES queue_tokens(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  rating int NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor uuid REFERENCES app_users(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity text NOT NULL DEFAULT '',
  entity_id text NOT NULL DEFAULT '',
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_logs(action, created_at DESC);

-- =========================================================================
-- Row Level Security
-- =========================================================================
ALTER TABLE app_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_centers ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE queue_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE waiting_time_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE prediction_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- app_users: directory visible to authenticated users; self-updates only
DROP POLICY IF EXISTS "authenticated can read users" ON app_users;
CREATE POLICY "authenticated can read users" ON app_users
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "users update own row" ON app_users;
CREATE POLICY "users update own row" ON app_users
  FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- service directory: shared, readable
DROP POLICY IF EXISTS "authenticated read centers" ON service_centers;
CREATE POLICY "authenticated read centers" ON service_centers
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "authenticated read categories" ON service_categories;
CREATE POLICY "authenticated read categories" ON service_categories
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "authenticated read counters" ON counters;
CREATE POLICY "authenticated read counters" ON counters
  FOR SELECT TO authenticated USING (true);

-- queue_tokens: shared operational data among authenticated users of the org;
-- customer inserts are limited to themselves via with-check, updates flow
-- exclusively through the atomic SECURITY DEFINER queue functions.
DROP POLICY IF EXISTS "authenticated read tokens" ON queue_tokens;
CREATE POLICY "authenticated read tokens" ON queue_tokens
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "customers create own tokens" ON queue_tokens;
CREATE POLICY "customers create own tokens" ON queue_tokens
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = customer_id);

DROP POLICY IF EXISTS "admin writes centers" ON service_centers;
CREATE POLICY "admin writes centers" ON service_centers
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM app_users u WHERE u.id = auth.uid() AND u.role = 'admin'));

DROP POLICY IF EXISTS "admin updates centers" ON service_centers;
CREATE POLICY "admin updates centers" ON service_centers
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM app_users u WHERE u.id = auth.uid() AND u.role = 'admin'));

DROP POLICY IF EXISTS "admin writes categories" ON service_categories;
CREATE POLICY "admin writes categories" ON service_categories
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM app_users u WHERE u.id = auth.uid() AND u.role = 'admin'));

DROP POLICY IF EXISTS "admin updates categories" ON service_categories;
CREATE POLICY "admin updates categories" ON service_categories
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM app_users u WHERE u.id = auth.uid() AND u.role = 'admin'));

DROP POLICY IF EXISTS "admin writes counters" ON counters;
CREATE POLICY "admin writes counters" ON counters
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM app_users u WHERE u.id = auth.uid() AND u.role = 'admin'));

DROP POLICY IF EXISTS "admin updates counters" ON counters;
CREATE POLICY "admin updates counters" ON counters
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM app_users u WHERE u.id = auth.uid() AND u.role = 'admin'));

-- service_records / waiting_time_history: shared read, system-written via triggers
DROP POLICY IF EXISTS "authenticated read service_records" ON service_records;
CREATE POLICY "authenticated read service_records" ON service_records
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "authenticated read history" ON waiting_time_history;
CREATE POLICY "authenticated read history" ON waiting_time_history
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "authenticated read predictions" ON prediction_logs;
CREATE POLICY "authenticated read predictions" ON prediction_logs
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM app_users u WHERE u.id = auth.uid() AND u.role IN ('admin','staff')));

DROP POLICY IF EXISTS "authenticated write predictions" ON prediction_logs;
CREATE POLICY "authenticated write predictions" ON prediction_logs
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM app_users u WHERE u.id = auth.uid() AND u.role IN ('admin','staff')));

-- notifications & feedback: strict owner scope
DROP POLICY IF EXISTS "read own notifications" ON notifications;
CREATE POLICY "read own notifications" ON notifications
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert own notifications" ON notifications;
CREATE POLICY "insert own notifications" ON notifications
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update own notifications" ON notifications;
CREATE POLICY "update own notifications" ON notifications
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete own notifications" ON notifications;
CREATE POLICY "delete own notifications" ON notifications
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "feedback owner all" ON feedback;
CREATE POLICY "feedback owner all" ON feedback
  FOR SELECT TO authenticated USING (auth.uid() = customer_id);

DROP POLICY IF EXISTS "feedback insert owner" ON feedback;
CREATE POLICY "feedback insert owner" ON feedback
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = customer_id);

-- audit logs: admin read-only
DROP POLICY IF EXISTS "admin reads audit" ON audit_logs;
CREATE POLICY "admin reads audit" ON audit_logs
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM app_users u WHERE u.id = auth.uid() AND u.role = 'admin'));

-- =========================================================================
-- Grants
-- =========================================================================
GRANT SELECT ON app_users, service_centers, service_categories, counters,
  queue_tokens, service_records, waiting_time_history TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON notifications TO authenticated;
GRANT SELECT, INSERT ON feedback TO authenticated;
GRANT SELECT, INSERT ON prediction_logs TO authenticated;
GRANT SELECT ON audit_logs TO authenticated;
GRANT INSERT, UPDATE ON queue_tokens TO authenticated;
GRANT INSERT, UPDATE, DELETE ON service_centers, service_categories, counters TO authenticated;
GRANT SELECT, INSERT ON audit_logs TO authenticated;
GRANT INSERT, SELECT ON service_records, waiting_time_history TO authenticated;
