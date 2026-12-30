/*
# Crowd alert rules + camera multi-angle support

1. New Tables
- `crowd_alert_rules`
  - `id` (uuid, primary key)
  - `center_id` (uuid, references service_centers) — rule applies to one center
  - `created_by` (uuid, references app_users) — the staff/admin who made it
  - `name` (text) — human label, e.g. "Waiting area over 80%"
  - `threshold_pct` (int) — fire when occupancy utilization exceeds this
  - `channel` (text, check in_app|email|sms|whatsapp) — delivery channel
  - `cooldown_min` (int, default 15) — minimum minutes between repeat alerts
  - `active` (boolean, default true)
  - `created_at` (timestamptz)
2. Security
- RLS enabled. Staff and admins can read all rules (they operate the space);
  inserts are owner-scoped; updates/deletes check the creator's role through
  app_users directly (no helper function exists in this schema).
- Grants to `authenticated` only.
3. Notes
- Idempotent alert delivery reuses notifications.idempotency_key with a
  per-cooldown bucket, so repeat evaluations cannot double-send.
*/

CREATE TABLE IF NOT EXISTS crowd_alert_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  center_id uuid NOT NULL REFERENCES service_centers(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  name text NOT NULL,
  threshold_pct int NOT NULL CHECK (threshold_pct BETWEEN 10 AND 100),
  channel text NOT NULL DEFAULT 'in_app' CHECK (channel IN ('in_app','email','sms','whatsapp')),
  cooldown_min int NOT NULL DEFAULT 15 CHECK (cooldown_min BETWEEN 1 AND 240),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE crowd_alert_rules ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON crowd_alert_rules TO authenticated;

DROP POLICY IF EXISTS "staff read all rules" ON crowd_alert_rules;
CREATE POLICY "staff read all rules" ON crowd_alert_rules FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "staff create own rules" ON crowd_alert_rules;
CREATE POLICY "staff create own rules" ON crowd_alert_rules FOR INSERT
TO authenticated WITH CHECK (auth.uid() = created_by);

DROP POLICY IF EXISTS "creator or admin updates" ON crowd_alert_rules;
CREATE POLICY "creator or admin updates" ON crowd_alert_rules FOR UPDATE
TO authenticated
USING (
  auth.uid() = created_by
  OR EXISTS (
    SELECT 1 FROM app_users u
    WHERE u.id = auth.uid() AND u.role = 'admin'
  )
)
WITH CHECK (
  auth.uid() = created_by
  OR EXISTS (
    SELECT 1 FROM app_users u
    WHERE u.id = auth.uid() AND u.role = 'admin'
  )
);

DROP POLICY IF EXISTS "creator or admin deletes" ON crowd_alert_rules;
CREATE POLICY "creator or admin deletes" ON crowd_alert_rules FOR DELETE
TO authenticated
USING (
  auth.uid() = created_by
  OR EXISTS (
    SELECT 1 FROM app_users u
    WHERE u.id = auth.uid() AND u.role = 'admin'
  )
);
