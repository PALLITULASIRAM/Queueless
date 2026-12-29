/*
# Per-day token uniqueness + skip notifications for historical seed rows

1. Purpose
   - Real queues reset token numbers every day, but the old UNIQUE
     (center_id, token_number) constraint made it impossible to have token 1
     on two different days. This broke the historical seed with duplicate key
     errors. Replaced with a per-day unique index (UTC day).
   - The trg_token_created_notify trigger created one notification per seed
     token (~thousands). It now skips rows marked as historical seed data.

2. Modified Objects
   - queue_tokens: dropped constraint queue_tokens_center_id_token_number_key,
     added unique index on (center_id, token_number, UTC day of created_at).
     Uses (created_at AT TIME ZONE 'UTC')::date, which is immutable and valid
     in an index expression.
   - notify_token_created(): early-return when NEW.note = 'historical seed'.

3. Security
   - No policy or grant changes.
*/
ALTER TABLE queue_tokens
  DROP CONSTRAINT IF EXISTS queue_tokens_center_id_token_number_key;

CREATE UNIQUE INDEX IF NOT EXISTS queue_tokens_center_day_number_key
  ON queue_tokens (center_id, token_number, ((created_at AT TIME ZONE 'UTC')::date));

CREATE OR REPLACE FUNCTION notify_token_created() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  c_name text;
BEGIN
  IF NEW.note = 'historical seed' THEN
    RETURN NEW;
  END IF;
  SELECT name INTO c_name FROM service_centers WHERE id = NEW.center_id;
  INSERT INTO notifications (user_id, title, body, kind, channel, token_id)
  VALUES (
    NEW.customer_id,
    'Token ' || NEW.token_number || ' created',
    'Your token at ' || COALESCE(c_name, 'the service center') || ' is confirmed. You will be notified when your turn approaches.',
    'success', 'in_app', NEW.id
  );
  RETURN NEW;
END;
$$;
