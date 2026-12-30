/*
# Intelligent notification system: preferences + idempotent delivery

1. New Tables
- `notification_preferences`
  - `user_id` (uuid, primary key, references app_users) — one row per customer
  - `channel_in_app`, `channel_email`, `channel_sms`, `channel_whatsapp` (boolean, default true except email default false) — which channels to receive
  - `notify_turn_approaching` (boolean, default true) — alert when a few people remain ahead
  - `notify_leave_by` (boolean, default true) — recommend when to leave home
  - `notify_delays` (boolean, default true) — alert on unexpected queue delays
  - `approach_threshold` (int, default 3) — fire "turn approaching" when this many people are ahead
  - `leave_buffer_min` (int, default 15) — minutes before predicted call time to leave home
  - `quiet_hours_*` (ints) — not yet enforced, reserved
2. Altered Tables
- `notifications`: added `idempotency_key` (text, nullable, unique) — a second insert with the
  same key is silently skipped, so repeated evaluation cycles never send duplicates.
3. Security
- RLS enabled on `notification_preferences`.
- Owner-scoped CRUD policies for `authenticated` (auth.uid() = user_id).
- Grants to `authenticated` only (per-column INSERT grant so users cannot spoof user_id,
  full SELECT/UPDATE/DELETE on own rows).
- Unique index backs the idempotency key; inserts that collide are ignored by the sender.
*/

CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  channel_in_app boolean NOT NULL DEFAULT true,
  channel_email boolean NOT NULL DEFAULT false,
  channel_sms boolean NOT NULL DEFAULT true,
  channel_whatsapp boolean NOT NULL DEFAULT true,
  notify_turn_approaching boolean NOT NULL DEFAULT true,
  notify_leave_by boolean NOT NULL DEFAULT true,
  notify_delays boolean NOT NULL DEFAULT true,
  approach_threshold int NOT NULL DEFAULT 3 CHECK (approach_threshold BETWEEN 1 AND 10),
  leave_buffer_min int NOT NULL DEFAULT 15 CHECK (leave_buffer_min BETWEEN 0 AND 60),
  quiet_start int NOT NULL DEFAULT 22,
  quiet_end int NOT NULL DEFAULT 7,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE notification_preferences ENABLE ROW LEVEL SECURITY;

GRANT SELECT, UPDATE, DELETE, INSERT (user_id, channel_in_app, channel_email, channel_sms, channel_whatsapp, notify_turn_approaching, notify_leave_by, notify_delays, approach_threshold, leave_buffer_min, quiet_start, quiet_end) ON notification_preferences TO authenticated;

DROP POLICY IF EXISTS "read own prefs" ON notification_preferences;
CREATE POLICY "read own prefs" ON notification_preferences FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert own prefs" ON notification_preferences;
CREATE POLICY "insert own prefs" ON notification_preferences FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update own prefs" ON notification_preferences;
CREATE POLICY "update own prefs" ON notification_preferences FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete own prefs" ON notification_preferences;
CREATE POLICY "delete own prefs" ON notification_preferences FOR DELETE TO authenticated USING (auth.uid() = user_id);

ALTER TABLE notifications ADD COLUMN IF NOT EXISTS idempotency_key text;
CREATE UNIQUE INDEX IF NOT EXISTS notifications_idempotency_key_idx ON notifications (idempotency_key) WHERE idempotency_key IS NOT NULL;

GRANT INSERT (user_id, title, body, kind, channel, token_id, idempotency_key) ON notifications TO authenticated;
