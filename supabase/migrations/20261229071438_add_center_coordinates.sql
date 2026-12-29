/*
# Add map coordinates to service centers

1. Modified Tables
- `service_centers`: added nullable columns `lat` (double precision) and `lng`
  (double precision). Nullable so nothing breaks if a center has no coordinates.
2. Data
- Backfills approximate real-world coordinates for the 6 seeded centers:
  4 in Springfield, 2 in Shelbyville, spread across each city so the map
  markers are visually distinct.
3. Security
- No policy changes. Columns are readable through the existing center SELECT
  policy; anon/authenticated need no extra grants for new columns of an
  already-granted table.
*/

ALTER TABLE service_centers ADD COLUMN IF NOT EXISTS lat double precision;
ALTER TABLE service_centers ADD COLUMN IF NOT EXISTS lng double precision;

UPDATE service_centers SET lat = 39.7990, lng = -89.6440 WHERE name = 'City General Hospital';
UPDATE service_centers SET lat = 39.7730, lng = -89.6620 WHERE name = 'First National Bank — Central';
UPDATE service_centers SET lat = 39.7810, lng = -89.6300 WHERE name = 'Municipal Services Office';
UPDATE service_centers SET lat = 39.7680, lng = -89.6700 WHERE name = 'CitizenCare Service Center';
UPDATE service_centers SET lat = 39.4120, lng = -88.7810 WHERE name = 'MediLab Diagnostics';
UPDATE service_centers SET lat = 39.3990, lng = -88.8020 WHERE name = 'The Ember Grill';
