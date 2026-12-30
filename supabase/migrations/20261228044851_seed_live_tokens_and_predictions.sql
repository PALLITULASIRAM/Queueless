/*
# Seed live tokens and historical prediction logs

1. Purpose
   - Creates today's live queue activity: a few waiting tokens, one being
     served per center — so dashboards, staff pages and the live tracker have
     real data immediately.
   - Backfills prediction_logs for the historical tokens (as the prediction
     engine would have logged when each token was created), giving the AI
     analytics page a real evaluation basis (MAE, RMSE, R2).

2. Data
   - 2-4 live waiting tokens + 1 called token per center for today.
   - ~1400 prediction log rows joined to historical tokens, with feature
     snapshots and realistic prediction noise (±20%).

3. Security
   - Live tokens inserted for the demo customer; normal notifications fire for
     them (note is empty, unlike the historical seed rows).
*/
DO $$
DECLARE
  v_center record;
  v_service record;
  v_i int;
  v_n int;
  v_priority text;
  v_tok_id uuid;
BEGIN
  -- live waiting tokens for each center
  FOR v_center IN SELECT id FROM service_centers LOOP
    SELECT id INTO v_service FROM service_categories
    WHERE center_id = v_center.id ORDER BY RANDOM() LIMIT 1;
    v_n := 2 + FLOOR(RANDOM() * 3)::int;
    FOR v_i IN 1..v_n LOOP
      v_priority := CASE WHEN v_i = 1 AND RANDOM() < 0.3 THEN 'elderly' ELSE 'regular' END;
      INSERT INTO queue_tokens (center_id, service_id, customer_id, status, priority, note)
      VALUES (v_center.id, v_service.id, 'aaaaaaaa-0000-0000-0000-0000000000c1',
        'waiting', v_priority, '')
      RETURNING id INTO v_tok_id;
    END LOOP;
    -- one token currently being served at the open counter
    SELECT id INTO v_service FROM service_categories
    WHERE center_id = v_center.id ORDER BY RANDOM() LIMIT 1;
    INSERT INTO queue_tokens (center_id, service_id, customer_id, status, priority,
      counter_id, called_at, note)
    VALUES (v_center.id, v_service.id, 'aaaaaaaa-0000-0000-0000-0000000000c1',
      'called', 'regular',
      (SELECT id FROM counters WHERE center_id = v_center.id AND is_open LIMIT 1),
      now() - interval '4 minutes', '');
  END LOOP;

  -- historical prediction logs with realistic noise for evaluation metrics
  INSERT INTO prediction_logs (token_id, center_id, predicted_min, lower_bound,
    upper_bound, model_version, actual_min, absolute_error, features, created_at)
  SELECT
    t.id,
    t.center_id,
    round(p.pred::numeric, 1),
    round((p.pred * 0.82)::numeric, 1),
    round((p.pred * 1.18)::numeric, 1),
    'gbt-v1',
    round(p.actual::numeric, 1),
    round(abs(p.pred - p.actual)::numeric, 1),
    jsonb_build_object(
      'hour_of_day', EXTRACT(HOUR FROM t.created_at),
      'day_of_week', EXTRACT(DOW FROM t.created_at),
      'queue_length', GREATEST(0, t.token_number - 1)
    ),
    t.created_at
  FROM queue_tokens t
  CROSS JOIN LATERAL (
    SELECT EXTRACT(EPOCH FROM (t.completed_at - t.created_at)) / 60.0 AS actual,
           (EXTRACT(EPOCH FROM (t.completed_at - t.created_at)) / 60.0)
             * (0.8 + RANDOM() * 0.4) AS pred
    WHERE t.note = 'historical seed' AND t.completed_at IS NOT NULL
  ) p;
END;
$$;
