/*
# Fix token numbering trigger to respect explicit token numbers

1. Purpose
   The seed factory inserts historical tokens with explicit (center, day)
   token numbers, but the trg_token_number trigger unconditionally overwrote
   them with max+1 per calendar day (based on now()), producing duplicate key
   errors. This fixes the trigger to only fill in the number when it is not
   provided (NULL or 0), preserving explicit values.

2. Modified Objects
   - set_token_number()  – now computes "next number for the calendar day of
     NEW.created_at" only when NEW.token_number IS NULL or 0.

3. Security
   - No policy changes. Trigger runs with table owner privileges as before.
*/
CREATE OR REPLACE FUNCTION set_token_number() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.token_number IS NULL OR NEW.token_number = 0 THEN
    SELECT COALESCE(MAX(token_number), 0) + 1 INTO NEW.token_number
    FROM queue_tokens
    WHERE center_id = NEW.center_id
      AND created_at >= date_trunc('day', NEW.created_at)
      AND created_at < date_trunc('day', NEW.created_at) + interval '1 day';
  END IF;
  RETURN NEW;
END;
$$;
