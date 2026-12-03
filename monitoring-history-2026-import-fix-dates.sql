-- Fix for monitoring-history-2026-import.sql (run 2026-12-03).
--
-- The imported entries had createdAt = the time of the import (3 Dec 2026). The submission tables take an
-- entry's submissionDate from createdAt, so all 2026 workbook readings were filed under 2026-12-03 and the
-- archive printed them into the December monthly PDFs (REC 7.8.9 and REC 7.9.1 "_2026-12.pdf").
--
-- This sets createdAt to the reading date (= submittedAt) on every imported entry and keeps the import time
-- in a new importedAt field. Entries entered in the app are not touched (their text is kept exactly).
-- It also clears the wrong submissionDate / group on the imported rows of the submission tables, so the
-- archive falls back to submittedAt and the next table rebuild assigns them to their own days.
--
-- Run once in the Supabase SQL editor. Safe to run again (an entry already fixed is skipped).

BEGIN;

-- formrecord:lha-water-monitoring
WITH cur AS (
  SELECT key, value FROM "KeyValue" WHERE key = 'formrecord:lha-water-monitoring' FOR UPDATE
),
els AS (
  SELECT t.e, t.ord FROM cur, json_array_elements(cur.value::json) WITH ORDINALITY AS t(e, ord)
),
fixed AS (
  SELECT ord, e,
         CASE WHEN e->>'source' = 'workbook-import' AND (e->>'createdAt') IS DISTINCT FROM (e->>'submittedAt')
              THEN (e::jsonb || jsonb_build_object('createdAt', e::jsonb->'submittedAt', 'importedAt', e::jsonb->'createdAt'))::text
         END AS newtxt
    FROM els
),
nv AS (
  SELECT '[' || string_agg(coalesce(newtxt, e::text), ',' ORDER BY ord) || ']' AS v, count(newtxt) AS n FROM fixed
),
upd AS (
  UPDATE "KeyValue" kv SET value = nv.v, "updatedAt" = now()
    FROM cur, nv WHERE kv.key = cur.key AND nv.n > 0
  RETURNING kv.key, cur.value AS before, kv.value AS after
),
kvh AS (
  INSERT INTO "KeyValueHistory" (key, action, before, after, actor, role)
  SELECT key, 'set', before, after, 'Workbook import', 'SYSTEM' FROM upd RETURNING key
)
INSERT INTO "SubmissionHistory" (key, "recordKey", "entryId", action, event, before, after, actor, role)
SELECT 'formrecord:lha-water-monitoring', 'lha-water-monitoring', e->>'id', 'change', 'set', e::text, newtxt, 'Workbook import', 'SYSTEM'
  FROM fixed WHERE newtxt IS NOT NULL AND EXISTS (SELECT 1 FROM upd);

-- monitoring_log:chiller-temperature-monitoring
WITH cur AS (
  SELECT key, value FROM "KeyValue" WHERE key = 'monitoring_log:chiller-temperature-monitoring' FOR UPDATE
),
els AS (
  SELECT t.e, t.ord FROM cur, json_array_elements(cur.value::json) WITH ORDINALITY AS t(e, ord)
),
fixed AS (
  SELECT ord, e,
         CASE WHEN e->>'source' = 'workbook-import' AND (e->>'createdAt') IS DISTINCT FROM (e->>'submittedAt')
              THEN (e::jsonb || jsonb_build_object('createdAt', e::jsonb->'submittedAt', 'importedAt', e::jsonb->'createdAt'))::text
         END AS newtxt
    FROM els
),
nv AS (
  SELECT '[' || string_agg(coalesce(newtxt, e::text), ',' ORDER BY ord) || ']' AS v, count(newtxt) AS n FROM fixed
),
upd AS (
  UPDATE "KeyValue" kv SET value = nv.v, "updatedAt" = now()
    FROM cur, nv WHERE kv.key = cur.key AND nv.n > 0
  RETURNING kv.key, cur.value AS before, kv.value AS after
),
kvh AS (
  INSERT INTO "KeyValueHistory" (key, action, before, after, actor, role)
  SELECT key, 'set', before, after, 'Workbook import', 'SYSTEM' FROM upd RETURNING key
)
INSERT INTO "SubmissionHistory" (key, "recordKey", "entryId", action, event, before, after, actor, role)
SELECT 'monitoring_log:chiller-temperature-monitoring', 'chiller-temperature-monitoring', e->>'id', 'change', 'set', e::text, newtxt, 'Workbook import', 'SYSTEM'
  FROM fixed WHERE newtxt IS NOT NULL AND EXISTS (SELECT 1 FROM upd);

-- monitoring_log:water-monitoring
WITH cur AS (
  SELECT key, value FROM "KeyValue" WHERE key = 'monitoring_log:water-monitoring' FOR UPDATE
),
els AS (
  SELECT t.e, t.ord FROM cur, json_array_elements(cur.value::json) WITH ORDINALITY AS t(e, ord)
),
fixed AS (
  SELECT ord, e,
         CASE WHEN e->>'source' = 'workbook-import' AND (e->>'createdAt') IS DISTINCT FROM (e->>'submittedAt')
              THEN (e::jsonb || jsonb_build_object('createdAt', e::jsonb->'submittedAt', 'importedAt', e::jsonb->'createdAt'))::text
         END AS newtxt
    FROM els
),
nv AS (
  SELECT '[' || string_agg(coalesce(newtxt, e::text), ',' ORDER BY ord) || ']' AS v, count(newtxt) AS n FROM fixed
),
upd AS (
  UPDATE "KeyValue" kv SET value = nv.v, "updatedAt" = now()
    FROM cur, nv WHERE kv.key = cur.key AND nv.n > 0
  RETURNING kv.key, cur.value AS before, kv.value AS after
),
kvh AS (
  INSERT INTO "KeyValueHistory" (key, action, before, after, actor, role)
  SELECT key, 'set', before, after, 'Workbook import', 'SYSTEM' FROM upd RETURNING key
)
INSERT INTO "SubmissionHistory" (key, "recordKey", "entryId", action, event, before, after, actor, role)
SELECT 'monitoring_log:water-monitoring', 'water-monitoring', e->>'id', 'change', 'set', e::text, newtxt, 'Workbook import', 'SYSTEM'
  FROM fixed WHERE newtxt IS NOT NULL AND EXISTS (SELECT 1 FROM upd);

-- Submission tables: drop the wrong 2026-12-03 date and group from the imported rows.
UPDATE sub_lha_water_monitoring           SET "submissionDate" = NULL, "submissionGroupId" = NULL WHERE id LIKE 'import\_lha\_%';
UPDATE sub_chiller_temperature_monitoring SET "submissionDate" = NULL, "submissionGroupId" = NULL WHERE id LIKE 'import\_chiller\_%';
UPDATE sub_water_monitoring               SET "submissionDate" = NULL, "submissionGroupId" = NULL WHERE id LIKE 'import\_water\_%';

-- Check: every imported entry now has createdAt = submittedAt (expect 174 / 236 / 233 fixed, 0 not fixed).
SELECT key,
       count(*) FILTER (WHERE e->>'source' = 'workbook-import' AND e->>'createdAt' =  e->>'submittedAt') AS fixed,
       count(*) FILTER (WHERE e->>'source' = 'workbook-import' AND e->>'createdAt' <> e->>'submittedAt') AS not_fixed,
       count(*) FILTER (WHERE e->>'source' IS DISTINCT FROM 'workbook-import') AS app_entries
  FROM "KeyValue", jsonb_array_elements(value::jsonb) e
 WHERE key IN ('formrecord:lha-water-monitoring', 'monitoring_log:chiller-temperature-monitoring', 'monitoring_log:water-monitoring')
 GROUP BY key;

COMMIT;
