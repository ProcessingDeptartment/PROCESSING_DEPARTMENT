-- REC 7.9.1 Chiller Temperature Monitoring: stored "Deviation: Yes" cleared on the three 1-3 Dec checks (2026-12-07)
-- Run in the Supabase SQL editor. Safe to re-run (a flag already corrected is left alone).
--
-- These three were marked a deviation only because the Freezer's dial temp (-13, -12, -5 °C) was checked
-- against the chiller range 0-10 °C. Judged against the freezer spec (-35 to 0 °C) every reading is in spec:
--   entry_1796123349942_eq5ji  1 Dec 13:16  Chiller 1 8.1/6.3  Chiller 2 6.6/8.2   Freezer -13
--   entry_1796196597551_42kc7  2 Dec 09:31  Chiller 1 4.8/6.3  Chiller 2 6.8/8.8   Freezer -12
--   entry_1796309395363_qu4r8  3 Dec 16:52  Chiller 1 9.1/10.0 Chiller 2 9.1/-     Freezer -5
-- Only the inSpec flag of these three entries changes, inside the live list (nothing else in the list is touched,
-- so entries saved in the meantime stay). The change is logged in KeyValueHistory like an app save.

BEGIN;

WITH ids(id) AS (VALUES ('entry_1796123349942_eq5ji'), ('entry_1796196597551_42kc7'), ('entry_1796309395363_qu4r8')),
cur AS (
  SELECT "key", "value" FROM "KeyValue"
   WHERE "key" = 'monitoring_log:chiller-temperature-monitoring'
     AND EXISTS (SELECT 1 FROM jsonb_array_elements("value"::jsonb) e
                  WHERE e->>'id' IN (SELECT id FROM ids) AND e->'inSpec' = 'false'::jsonb)
   FOR UPDATE
),
nxt AS (
  SELECT cur."key", cur."value" AS before,
         (SELECT jsonb_agg(CASE WHEN t.e->>'id' IN (SELECT id FROM ids) AND t.e->'inSpec' = 'false'::jsonb
                                THEN jsonb_set(t.e, '{inSpec}', 'true'::jsonb) ELSE t.e END ORDER BY t.ord)
            FROM jsonb_array_elements(cur."value"::jsonb) WITH ORDINALITY AS t(e, ord))::text AS after
    FROM cur
),
upd AS (
  UPDATE "KeyValue" k SET "value" = nxt.after, "updatedAt" = now()
    FROM nxt WHERE k."key" = nxt."key"
  RETURNING k."key"
)
INSERT INTO "KeyValueHistory" ("key", "action", "before", "after", "actor", "role", "at")
SELECT nxt."key", 'set', nxt.before, nxt.after, 'SQL fix 2026-12-07: Freezer judged on freezer spec (inSpec corrected on 3 entries)', 'admin', now()
  FROM nxt JOIN upd ON upd."key" = nxt."key";

-- The query table copy of the same three entries
UPDATE sub_chiller_temperature_monitoring
   SET "inSpec" = TRUE,
       "rawJson" = jsonb_set("rawJson"::jsonb, '{inSpec}', 'true'::jsonb)::text
 WHERE "id" IN ('entry_1796123349942_eq5ji', 'entry_1796196597551_42kc7', 'entry_1796309395363_qu4r8')
   AND "inSpec" = FALSE;

-- Check: expect three rows, all true, in both places
SELECT e->>'id' AS id, e->'inSpec' AS in_spec_log, s."inSpec" AS in_spec_table
  FROM "KeyValue" k, jsonb_array_elements(k."value"::jsonb) e
  JOIN sub_chiller_temperature_monitoring s ON s."id" = e->>'id'
 WHERE k."key" = 'monitoring_log:chiller-temperature-monitoring'
   AND e->>'id' IN ('entry_1796123349942_eq5ji', 'entry_1796196597551_42kc7', 'entry_1796309395363_qu4r8');

COMMIT;
