/*
# Profile sync, prediction reconciliation, priority guard

1. Purpose
   - Auto-create app_users row when a user signs up (auth.users trigger).
   - Auto-create notifications for token state changes (called/serving/completed/skipped).
   - When a token completes, reconcile prediction_logs with the actual wait
     (absolute error) for model evaluation metrics (MAE, RMSE, R2).
   - Enforce emergency priority approval rules.

2. Functions
   - handle_new_user()            – trigger on auth.users
   - notify_token_status()        – trigger on queue_tokens status changes
   - reconcile_prediction()       – trigger on queue_tokens completion
   - approve_priority(token, actor) – staff/admin only; sets priority + approver

3. Security
   - handle_new_user is SECURITY DEFINER (inserts into app_users).
   - approve_priority definer, staff/admin checked, EXECUTE to authenticated.
*/
CREATE OR REPLACE FUNCTION handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER AS $$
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

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

CREATE OR REPLACE FUNCTION notify_token_status() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF NEW.status = 'called' AND OLD.status = 'waiting' THEN
    INSERT INTO notifications (user_id, title, body, kind, channel, token_id)
    VALUES (NEW.customer_id, 'It is your turn',
      'Token ' || NEW.token_number || ' is called. Please proceed to the counter.',
      'warning', 'in_app', NEW.id);
  ELSIF NEW.status = 'completed' AND OLD.status IN ('called','serving') THEN
    INSERT INTO notifications (user_id, title, body, kind, channel, token_id)
    VALUES (NEW.customer_id, 'Service completed',
      'Your token ' || NEW.token_number || ' was completed. Thank you for using QueueLess.',
      'success', 'in_app', NEW.id);
  ELSIF NEW.status = 'skipped' THEN
    INSERT INTO notifications (user_id, title, body, kind, channel, token_id)
    VALUES (NEW.customer_id, 'Token skipped',
      'Your token ' || NEW.token_number || ' was skipped. Please contact staff or ask them to recall you.',
      'error', 'in_app, ', NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_token_status_notify ON queue_tokens;
CREATE TRIGGER trg_token_status_notify AFTER UPDATE ON queue_tokens
  FOR EACH ROW EXECUTE FUNCTION notify_token_status();

CREATE OR REPLACE FUNCTION reconcile_prediction() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_wait numeric;
BEGIN
  IF NEW.status = 'completed' AND OLD.status IN ('called','serving') THEN
    v_wait := EXTRACT(EPOCH FROM (NEW.completed_at - NEW.created_at)) / 60.0;
    UPDATE prediction_logs
    SET actual_min = v_wait,
        absolute_error = ABS(predicted_min - v_wait)
    WHERE id = (
      SELECT id FROM prediction_logs
      WHERE token_id = NEW.id
      ORDER BY created_at DESC LIMIT 1
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_reconcile_prediction ON queue_tokens;
CREATE TRIGGER trg_reconcile_prediction AFTER UPDATE ON queue_tokens
  FOR EACH ROW EXECUTE FUNCTION reconcile_prediction();

CREATE OR REPLACE FUNCTION approve_priority(
  p_token_id uuid, p_priority text, p_actor uuid
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE v_role text;
BEGIN
  SELECT role INTO v_role FROM app_users WHERE id = p_actor;
  IF v_role NOT IN ('staff','admin') THEN
    RAISE EXCEPTION 'Only staff or admins can approve priority';
  END IF;
  IF p_priority NOT IN ('emergency','disability','elderly','appointment','regular') THEN
    RAISE EXCEPTION 'Invalid priority';
  END IF;
  UPDATE queue_tokens
  SET priority = p_priority,
      priority_approved_by = CASE WHEN p_priority = 'emergency' THEN p_actor ELSE priority_approved_by END
  WHERE id = p_token_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Token not found'; END IF;
  INSERT INTO audit_logs (actor, action, entity, entity_id, detail)
  VALUES (p_actor, 'approve_priority', 'queue_tokens', p_token_id::text,
    jsonb_build_object('priority', p_priority));
END;
$$;

REVOKE EXECUTE ON FUNCTION approve_priority(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION approve_priority(uuid, text, uuid) TO authenticated;
