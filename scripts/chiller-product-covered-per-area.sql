-- REC 7.9.1 Chiller Temperature Monitoring: "Product covered" asked per area (2026-12-07)
-- Run in the Supabase SQL editor. Safe to re-run.
--
--  * Product covered moves from the entry (one answer for the whole check) into each area card, after Product temp,
--    so it shows as its own column in the entries table and the PDF.
--  * In an area where a Product temp is entered, Product covered must be answered (monitoring-log.js requiredWhen).
--  * Older entries keep their single answer; the app shows it in each of their areas.
-- Then: node --env-file=.env scripts/export-record-defs.mjs, commit public/data/record-defs/chiller-temperature-monitoring.json.

BEGIN;

-- 1. Product covered as an area field, straight after Product temp (any earlier copy replaced)
UPDATE "RecordDefinition" d
   SET "extraJson" = jsonb_set(d."extraJson", '{repeatingRows,rowFields}', (
         SELECT jsonb_agg(s.e ORDER BY s.ord)
           FROM (
             SELECT t.e, t.ord::numeric AS ord
               FROM jsonb_array_elements(d."extraJson"->'repeatingRows'->'rowFields') WITH ORDINALITY AS t(e, ord)
              WHERE t.e->>'key' <> 'productCovered'
             UNION ALL
             SELECT '{"key":"productCovered","label":"Product covered","type":"yesno",
                      "requiredWhen":{"field":"productTemp","filled":true},
                      "requiredMessage":"Product covered must be answered when a product temp is entered."}'::jsonb,
                    (SELECT t2.ord FROM jsonb_array_elements(d."extraJson"->'repeatingRows'->'rowFields') WITH ORDINALITY AS t2(e, ord)
                      WHERE t2.e->>'key' = 'productTemp') + 0.5
           ) s)),
       "version" = d."version" + 1
 WHERE d."recordKey" = 'chiller-temperature-monitoring'
   AND d."extraJson"->'repeatingRows'->'rowFields' @> '[{"key":"productTemp"}]';

-- 2. The entry-level question goes
DELETE FROM "RecordFieldDef"
 WHERE "recordKey" = 'chiller-temperature-monitoring' AND "key" = 'productCovered'
   AND "parentFieldKey" IS NULL AND "sectionIndex" IS NULL;

-- Check: expect chillerUnit, dialTemp, productTemp, productCovered, correctiveAction
SELECT "version", jsonb_path_query_array("extraJson", '$.repeatingRows.rowFields[*].key') AS area_fields
  FROM "RecordDefinition" WHERE "recordKey" = 'chiller-temperature-monitoring';

COMMIT;
