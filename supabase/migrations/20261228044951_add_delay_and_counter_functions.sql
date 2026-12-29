/*
# Fix skip notification channel, add delay report + counter control functions

1. Purpose
   - Fixes a typo in notify_token_status(): the "skipped" notification used
     channel 'in_app, ' (with a trailing comma) which violates the channel
     CHECK constraint and would make every skip operation fail.
   - Adds report_delay(center, minutes, actor): staff/admin report a service
     delay; every waiting customer at the center gets a notification and the
     action is audit-logged.
   - Adds set_counter_open(counter, open, actor): staff/admin open or close a
     counter; audit-logged. The Queue Intelligence Agent uses this when an
     administrator approves its recommendation.

2. Modified Objects
   - notify_token_status(): corrected channel literal.
   - New functions report_delay(uuid, int, uuid), set_counter_open(uuid, boolean, uuid).

3. Security
   - Both new functions are SECURITY DEFINER, verify staff/admin role, and are
     granted EXECUTE to authenticated only.
*/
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
      'error', 'in_app', NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION report_delay(
  p_center_id uuid, p_minutes int, p_actor uuid
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_role text;
  v_waiting record;
BEGIN
  SELECT role INTO v_role FROM app_users WHERE id = p_actor;
  IF v_role NOT IN ('staff','admin') THEN
    RAISE EXCEPTION 'Only staff or admins can report delays';
  END IF;

  FOR v_waiting IN
    SELECT DISTINCT customer_id FROM queue_tokens
    WHERE center_id = p_center_id AND status = 'waiting'
  LOOP
    INSERT INTO notifications (user_id, title, body, kind, channel)
    VALUES (v_waiting.customer_id, 'Service delay',
      'A delay of about ' || p_minutes || ' minutes was reported at your service center. Thank you for your patience.',
      'warning', 'in_app');
  END LOOP;

  INSERT INTO audit_logs (actor, action, entity, entity_id, detail)
  VALUES (p_actor, 'report_delay', 'service_centers', p_center_id::text,
    jsonb_build_object('minutes', p_minutes));
END;
$$;

CREATE OR REPLACE FUNCTION set_counter_open(
  p_counter_id uuid, p_open boolean, p_actor uuid
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_role text;
BEGIN
  SELECT role INTO v_role FROM app_users WHERE id = p_actor;
  IF v_role NOT IN ('staff','admin') THEN
    RAISE EXCEPTION 'Only staff or admins can change counter status';
  END IF;
  UPDATE counters SET is_open = p_open WHERE id = p_counter_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Counter not found'; END IF;
  INSERT INTO audit_logs (actor, action, entity, entity_id, detail)
  VALUES (p_actor, CASE WHEN p_open THEN 'open_counter' ELSE 'close_counter' END,
    'counters', p_counter_id::text, '{}');
END;
$$;

REVOKE EXECUTE ON FUNCTION report_delay(uuid, int, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION set_counter_open(uuid, boolean, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION report_delay(uuid, int, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION set_counter_open(uuid, boolean, uuid) TO authenticated;
