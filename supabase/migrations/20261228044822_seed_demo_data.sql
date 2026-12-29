/*
# Seed realistic development data

1. Purpose
   Populates the platform with a believable multi-center environment and
   generates ~3 weeks of realistic historical queue data so the machine-learning
   model has a real training set and the dashboards show live numbers from day
   one.

2. Data
   - 6 service centers: hospital, bank, government office, lab, restaurant,
     customer service center.
   - 17 service categories across centers (with realistic base durations).
   - 15 counters with staff assignments.
   - ~3 weeks of completed historical tokens with peak-hour patterns
     (11-13h and 16-18h busier) and waiting times that grow with people ahead
     and shrink with open counters.
   - A demo customer owns the historical tokens.

3. Security
   - Data inserted as the migration owner; RLS applies to clients.

4. Notes
   - Token numbers are unique per center per UTC day; numbering restarts daily.
   - The demo customer auth user is created before its profile row.
*/
-- ------------------------------------------- demo customer (auth first)
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-0000000000c1',
  'authenticated', 'authenticated', 'demo.customer@queueless.app',
  extensions.crypt('queueless-demo', extensions.gen_salt('bf')), now(),
  jsonb_build_object('provider','email','providers', jsonb_build_array('email'), 'role','customer'),
  jsonb_build_object('full_name','Demo Customer'), now(), now())
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------- centers
INSERT INTO service_centers (id, name, type, address, city, description, open_hour, close_hour) VALUES
  ('11111111-1111-1111-1111-111111111111', 'City General Hospital', 'hospital', '12 Health Ave', 'Springfield', 'Emergency, out-patient and diagnostics for the metro area.', 0, 23),
  ('22222222-2222-2222-2222-222222222222', 'First National Bank — Central', 'bank', '88 Market St', 'Springfield', 'Personal and business banking services.', 9, 16),
  ('33333333-3333-3333-3333-333333333333', 'Municipal Services Office', 'government', '4 Civic Plaza', 'Springfield', 'Permits, registrations and civil documents.', 8, 17),
  ('44444444-4444-4444-4444-444444444444', 'MediLab Diagnostics', 'laboratory', '7 Wellness Blvd', 'Shelbyville', 'Blood work, imaging and health screenings.', 7, 19),
  ('55555555-5555-5555-5555-555555555555', 'The Ember Grill', 'restaurant', '3 Riverside Walk', 'Shelbyville', 'Walk-in and reserved dining.', 11, 22),
  ('66666666-6666-6666-6666-666666666666', 'CitizenCare Service Center', 'service', '150 Unity Rd', 'Springfield', 'Telecom, utilities and customer-care desk.', 9, 18)
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------- services
INSERT INTO service_categories (id, center_id, name, description, base_duration_min, icon) VALUES
  ('aaaa1111-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'General Consultation', 'See a general physician', 14, 'stethoscope'),
  ('aaaa1111-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Vaccination', 'Standard immunizations', 7, 'syringe'),
  ('aaaa1111-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'Specialist Referral', 'Consult with a specialist', 22, 'user-doctor'),
  ('aaaa1111-0000-0000-0000-000000000004', '22222222-2222-2222-2222-222222222222', 'Account Services', 'Open or update accounts', 11, 'wallet'),
  ('aaaa1111-0000-0000-0000-000000000005', '22222222-2222-2222-2222-222222222222', 'Loan Advisory', 'Discuss loan options', 19, 'file-text'),
  ('aaaa1111-0000-0000-0000-000000000006', '22222222-2222-2222-2222-222222222222', 'Card & ATM Services', 'Issue or replace cards', 6, 'credit-card'),
  ('aaaa1111-0000-0000-0000-000000000007', '33333333-3333-3333-3333-333333333333', 'Permits & Licenses', 'Apply for permits', 16, 'file-badge'),
  ('aaaa1111-0000-0000-0000-000000000008', '33333333-3333-3333-3333-333333333333', 'Civil Registry', 'Certificates and registrations', 12, 'book-open'),
  ('aaaa1111-0000-0000-0000-000000000009', '33333333-3333-3333-3333-333333333333', 'Tax Assistance', 'Help with tax filings', 18, 'calculator'),
  ('aaaa1111-0000-0000-0000-000000000010', '44444444-4444-4444-4444-444444444444', 'Blood Tests', 'Routine blood panels', 8, 'droplets'),
  ('aaaa1111-0000-0000-0000-000000000011', '44444444-4444-4444-4444-444444444444', 'Imaging', 'X-ray and ultrasound', 17, 'scan'),
  ('aaaa1111-0000-0000-0000-000000000012', '44444444-4444-4444-4444-444444444444', 'Health Screening', 'Full checkup packages', 26, 'heart-pulse'),
  ('aaaa1111-0000-0000-0000-000000000013', '55555555-5555-5555-5555-555555555555', 'Walk-in Dining', 'Table for walk-in guests', 4, 'utensils'),
  ('aaaa1111-0000-0000-0000-000000000014', '55555555-5555-5555-5555-555555555555', 'Reserved Table', 'Pick up your reservation', 3, 'calendar-check'),
  ('aaaa1111-0000-0000-0000-000000000015', '66666666-6666-6666-6666-666666666666', 'Billing Support', 'Resolve billing questions', 10, 'receipt'),
  ('aaaa1111-0000-0000-0000-000000000016', '66666666-6666-6666-6666-666666666666', 'Technical Support', 'Device and connectivity help', 13, 'wrench'),
  ('aaaa1111-0000-0000-0000-000000000017', '66666666-6666-6666-6666-666666666666', 'Plan Upgrades', 'Change your plan', 9, 'arrow-up-circle')
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------- counters
INSERT INTO counters (id, center_id, name, counter_number, assigned_staff, is_open) VALUES
  ('cccccccc-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Consultation Room 1', 1, 'aaaaaaaa-0000-0000-0000-0000000000b1', true),
  ('cccccccc-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Consultation Room 2', 2, NULL, false),
  ('cccccccc-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'Vaccination Room', 3, NULL, false),
  ('cccccccc-0000-0000-0000-000000000004', '22222222-2222-2222-2222-222222222222', 'Teller Desk 1', 1, 'aaaaaaaa-0000-0000-0000-0000000000b2', true),
  ('cccccccc-0000-0000-0000-000000000005', '22222222-2222-2222-2222-222222222222', 'Teller Desk 2', 2, NULL, false),
  ('cccccccc-0000-0000-0000-000000000006', '22222222-2222-2222-2222-222222222222', 'Advisory Office', 3, NULL, false),
  ('cccccccc-0000-0000-0000-000000000007', '33333333-3333-3333-3333-333333333333', 'Permit Window', 1, 'aaaaaaaa-0000-0000-0000-0000000000b3', true),
  ('cccccccc-0000-0000-0000-000000000008', '33333333-3333-3333-3333-333333333333', 'Registry Window', 2, NULL, false),
  ('cccccccc-0000-0000-0000-000000000009', '44444444-4444-4444-4444-444444444444', 'Sampling Bay 1', 1, 'aaaaaaaa-0000-0000-0000-0000000000b4', true),
  ('cccccccc-0000-0000-0000-000000000010', '44444444-4444-4444-4444-444444444444', 'Imaging Suite', 2, NULL, false),
  ('cccccccc-0000-0000-0000-000000000011', '44444444-4444-4444-4444-444444444444', 'Screening Room', 3, NULL, false),
  ('cccccccc-0000-0000-0000-000000000012', '55555555-5555-5555-5555-555555555555', 'Host Desk', 1, 'aaaaaaaa-0000-0000-0000-0000000000b5', true),
  ('cccccccc-0000-0000-0000-000000000013', '55555555-5555-5555-5555-555555555555', 'Bar Seating', 2, NULL, false),
  ('cccccccc-0000-0000-0000-000000000014', '66666666-6666-6666-6666-666666666666', 'Help Desk 1', 1, 'aaaaaaaa-0000-0000-0000-0000000000b6', true),
  ('cccccccc-0000-0000-0000-000000000015', '66666666-6666-6666-6666-666666666666', 'Help Desk 2', 2, NULL, false)
ON CONFLICT DO NOTHING;

-- ------------------------------------------------- historical token factory
DO $$
DECLARE
  v_center_id uuid;
  v_open int;
  v_close int;
  v_service_id uuid;
  v_base numeric;
  v_counters int;
  v_day int;
  v_dow int;
  v_hour int;
  v_n int;
  v_i int;
  v_people int;
  v_wait numeric;
  v_created timestamptz;
  v_called timestamptz;
  v_completed timestamptz;
  v_tok int;
  v_priority text;
  v_customer uuid;
  v_counter_id uuid;
  v_token_id uuid;
BEGIN
  v_customer := 'aaaaaaaa-0000-0000-0000-0000000000c1';

  FOR v_center_id, v_open, v_close IN
    SELECT id, open_hour, close_hour FROM service_centers
  LOOP
    FOR v_day IN 1..21 LOOP
      v_dow := EXTRACT(DOW FROM (now() - (v_day || ' days')::interval))::int;
      v_tok := 0;  -- token numbers restart each day
      FOR v_hour IN v_open .. GREATEST(v_open, v_close - 1) LOOP
        v_n := 2 + FLOOR(RANDOM() * 4)::int
             + CASE WHEN v_hour BETWEEN 11 AND 13 THEN 3 ELSE 0 END
             + CASE WHEN v_hour BETWEEN 16 AND 18 THEN 2 ELSE 0 END
             + CASE WHEN v_dow = 0 THEN 1 ELSE 0 END;
        FOR v_i IN 1..v_n LOOP
          SELECT id, base_duration_min INTO v_service_id, v_base
          FROM service_categories WHERE center_id = v_center_id
          ORDER BY RANDOM() LIMIT 1;
          SELECT COUNT(*) INTO v_counters FROM counters WHERE center_id = v_center_id AND is_open;
          v_people := FLOOR(RANDOM() * GREATEST(1, v_i))::int;
          v_wait := GREATEST(1,
            v_people * v_base * 0.9 / GREATEST(1, v_counters)
            + (CASE WHEN v_hour BETWEEN 11 AND 13 THEN 6 ELSE 0 END)
            + RANDOM() * 6 - 2);
          v_created := date_trunc('day', now()) - (v_day || ' days')::interval
                     + (v_hour || ' hours')::interval
                     + (FLOOR(RANDOM()*55) || ' minutes')::interval;
          v_called := v_created + (v_wait || ' minutes')::interval;
          v_completed := v_called + (v_base || ' minutes')::interval;
          v_priority := CASE WHEN RANDOM() < 0.04 THEN 'elderly'
                             WHEN RANDOM() < 0.02 THEN 'disability'
                             WHEN RANDOM() < 0.02 THEN 'appointment'
                             ELSE 'regular' END;
          v_tok := v_tok + 1;
          INSERT INTO queue_tokens (token_number, center_id, service_id, customer_id,
            status, priority, created_at, called_at, completed_at, note)
          VALUES (v_tok, v_center_id, v_service_id, v_customer,
            'completed', v_priority, v_created, v_called, v_completed, 'historical seed')
          RETURNING id INTO v_token_id;

          SELECT id INTO v_counter_id FROM counters
          WHERE center_id = v_center_id ORDER BY RANDOM() LIMIT 1;
          INSERT INTO service_records (token_id, counter_id, started_at, finished_at, duration_min)
          VALUES (v_token_id, v_counter_id, v_called, v_completed, v_base);

          INSERT INTO waiting_time_history (center_id, service_id, people_ahead,
            active_counters, wait_minutes, hour_of_day, day_of_week, base_duration, recorded_at)
          VALUES (v_center_id, v_service_id, v_people, v_counters, v_wait,
                  v_hour, v_dow, v_base, v_created);
        END LOOP;
      END LOOP;
    END LOOP;
  END LOOP;
END;
$$;
