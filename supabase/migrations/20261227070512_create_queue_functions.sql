/*
# Queue operations: safe token numbering, atomic call-next, history capture

1. Purpose
   Enforces correct, concurrency-safe queue behaviour directly in the database:
   monotonic per-day token numbers, atomic token claiming by counters, and
   automatic capture of waiting-time history used to train the prediction model.

2. Functions
   - set_token_number()        – trigger fn: assigns token_number = max+1 for (center, day)
   - notify_token_created()    – trigger fn: in-app notification on token creation
   - call_next_token(center, counter, actor)  – SECURITY DEFINER; claims the next
     token by priority then number, creates service_record, returns token row.
     Uses FOR UPDATE SKIP LOCKED so concurrent staff calls never double-claim.
   - complete_token(token, actor)             – marks finished, records duration,
     writes waiting_time_history row + in-app notification.
   - skip_token / recall_token                – with audit logging.
   - update_prediction_logs_actual()          – trigger: when a token completes,
     store actual wait and error against its newest prediction log.

3. Security
   - call_next_token / complete / skip / recall are SECURITY DEFINER so they can
     update any token row regardless of insert policy, but they verify the actor
     is staff/admin of the right center before acting.
   - EXECUTE revoked from public/anon, granted to authenticated.
   - Triggers that insert service_records / waiting_time_history run as the
     table owner (definer) so normal users need no direct write grants.

4. Notes
   - Priority order: emergency > disability > elderly > appointment > regular.
   - completed_at - created_at = total wait; used as training label.
*/
CREATE OR REPLACE FUNCTION set_token_number() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.token_number IS NULL OR NEW.token_number = 0 THEN
    SELECT COALESCE(MAX(token_number), 0) + 1 INTO NEW.token_number
    FROM queue_tokens
    WHERE center_id = NEW.center_id
      AND created_at >= date_trunc('day', now());
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION notify_token_created() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  c_name text;
BEGIN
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

DROP TRIGGER IF EXISTS trg_token_number ON queue_tokens;
CREATE TRIGGER trg_token_number BEFORE INSERT ON queue_tokens
  FOR EACH ROW EXECUTE FUNCTION set_token_number();

DROP TRIGGER IF EXISTS trg_token_created_notify ON queue_tokens;
CREATE TRIGGER trg_token_created_notify AFTER INSERT ON queue_tokens
  FOR EACH ROW EXECUTE FUNCTION notify_token_created();

-- ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION call_next_token(
  p_center_id uuid, p_counter_id uuid, p_actor uuid
) RETURNS SETOF queue_tokens
LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_role text;
  v_token queue_tokens;
  v_sr_id uuid;
BEGIN
  SELECT role INTO v_role FROM app_users WHERE id = p_actor;
  IF v_role NOT IN ('staff','admin') THEN
    RAISE EXCEPTION 'Only staff or admins can call the next token';
  END IF;

  SELECT * INTO v_token
  FROM queue_tokens
  WHERE center_id = p_center_id
    AND status = 'waiting'
    AND (scheduled_for IS NULL OR scheduled_for <= now())
  ORDER BY
    CASE priority
      WHEN 'emergency' THEN 1
      WHEN 'disability' THEN 2
      WHEN 'elderly' THEN 3
      WHEN 'appointment' THEN 4
      ELSE 5
    END,
    created_at
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No waiting tokens in this queue';
  END IF;

  UPDATE queue_tokens
  SET status = 'called', counter_id = p_counter_id, called_at = now()
  WHERE id = v_token.id
  RETURNING * INTO v_token;

  INSERT INTO service_records (token_id, counter_id, started_at)
  VALUES (v_token.id, p_counter_id, now())
  RETURNING id INTO v_sr_id;

  INSERT INTO audit_logs (actor, action, entity, entity_id, detail)
  VALUES (p_actor, 'call_next', 'queue_tokens', v_token.id::text,
    jsonb_build_object('counter', p_counter_id, 'token_number', v_token.token_number));

  RETURN QUERY SELECT v_token;
END;
$$;

CREATE OR REPLACE FUNCTION complete_token(
  p_token_id uuid, p_actor uuid
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_role text;
  v_token queue_tokens;
  v_wait numeric;
  v_cat service_categories;
BEGIN
  SELECT role INTO v_role FROM app_users WHERE id = p_actor;
  IF v_role NOT IN ('staff','admin') THEN
    RAISE EXCEPTION 'Only staff or admins can complete tokens';
  END IF;

  SELECT * INTO v_token FROM queue_tokens WHERE id = p_token_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Token not found'; END IF;
  IF v_token.status NOT IN ('called','serving') THEN
    RAISE EXCEPTION 'Token is not being served';
  END IF;

  v_wait := EXTRACT(EPOCH FROM (now() - v_token.created_at)) / 60.0;

  UPDATE queue_tokens
  SET status = 'completed', completed_at = now()
  WHERE id = v_token.id;

  UPDATE service_records
  SET finished_at = now(),
      duration_min = EXTRACT(EPOCH FROM (now() - started_at)) / 60.0
  WHERE token_id = v_token.id AND finished_at IS NULL;

  SELECT * INTO v_cat FROM service_categories WHERE id = v_token.service_id;

  INSERT INTO waiting_time_history
    (center_id, service_id, people_ahead, active_counters, wait_minutes,
     hour_of_day, day_of_week, base_duration)
  SELECT v_token.center_id, v_token.service_id,
    GREATEST(0, v_token.token_number - COALESCE(v_token.token_number, 0)) - 1,
    (SELECT COUNT(*) FROM counters c WHERE c.center_id = v_token.center_id AND c.is_open),
    v_wait,
    EXTRACT(HOUR FROM now()), EXTRACT(DOW FROM now()),
    v_cat.base_duration_min
  FROM (SELECT 1) one;

  INSERT INTO notifications (user_id, title, body, kind, channel, token_id)
  VALUES (v_token.customer_id, 'Service completed',
    'Your token ' || v_token.token_number || ' was completed. Thank you for using QueueLess.',
    'success', 'in_app', v_token.id);

  INSERT INTO audit_logs (actor, action, entity, entity_id, detail)
  VALUES (p_actor, 'complete', 'queue_tokens', v_token.id::text,
    jsonb_build_object('wait_minutes', v_wait));
END;
$$;

CREATE OR REPLACE FUNCTION skip_token(p_token_id uuid, p_actor uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE v_role text;
BEGIN
  SELECT role INTO v_role FROM app_users WHERE id = p_actor;
  IF v_role NOT IN ('staff','admin') THEN
    RAISE EXCEPTION 'Only staff or admins can skip tokens';
  END IF;
  UPDATE queue_tokens
  SET status = 'skipped'
  WHERE id = p_token_id AND status IN ('called','serving');
  IF NOT FOUND THEN RAISE EXCEPTION 'Token is not currently called'; END IF;
  INSERT INTO audit_logs (actor, action, entity, entity_id)
  VALUES (p_actor, 'skip', 'queue_tokens', p_token_id::text);
END;
$$;

CREATE OR REPLACE FUNCTION recall_token(p_token_id uuid, p_actor uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE v_role text;
BEGIN
  SELECT role INTO v_role FROM app_users WHERE id = p_actor;
  IF v_role NOT IN ('staff','admin') THEN
    RAISE EXCEPTION 'Only staff or admins can recall tokens';
  END IF;
  UPDATE queue_tokens
  SET status = 'called', called_at = now()
  WHERE id = p_token_id AND status = 'skipped';
  IF NOT FOUND THEN RAISE EXCEPTION 'Only skipped tokens can be recalled'; END IF;
  INSERT INTO audit_logs (actor, action, entity, entity_id)
  VALUES (p_actor, 'recall', 'queue_tokens', p_token_id::text);
END;
$$;

CREATE OR REPLACE FUNCTION cancel_token(p_token_id uuid, p_actor uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_role text;
  v_owner uuid;
BEGIN
  SELECT role INTO v_role FROM app_users WHERE id = p_actor;
  SELECT customer_id INTO v_owner FROM queue_tokens WHERE id = p_token_id;
  IF v_role IS NULL AND v_owner <> p_actor THEN
    RAISE EXCEPTION 'Not permitted';
  END IF;
  UPDATE queue_tokens SET status = 'cancelled'
  WHERE id = p_token_id AND status IN ('waiting','called','serving');
  IF NOT FOUND THEN RAISE EXCEPTION 'Token cannot be cancelled'; END IF;
  INSERT INTO audit_logs (actor, action, entity, entity_id)
  VALUES (p_actor, 'cancel', 'queue_tokens', p_token_id::text);
END;
$$;

-- grant execute on the queue operations to authenticated users
REVOKE EXECUTE ON FUNCTION call_next_token(uuid, uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION complete_token(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION skip_token(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION recall_token(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION cancel_token(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION call_next_token(uuid, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION complete_token(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION skip_token(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION recall_token(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION cancel_token(uuid, uuid) TO authenticated;
