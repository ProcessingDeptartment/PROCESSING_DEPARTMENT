-- REC 7.4.0 Dry Cooking: cooking date = date of submission, except bulk-imported entries.
--
-- Follows 20261203120000_dry_cooking_pot_record_date. The 6 bulk-imported entries (DPR01180-01182,
-- 3DP00197-00199) were submitted on upload day (8/9 Oct 2026), not cooking day, and their stand-in cooking
-- date (= receiving date) was cleared on 3 Dec 2026 because the real date is not on record. Without this
-- change they would fall back to the upload day; now their pots have no recordDate (blank in REC 7.4.2).
--
-- recordDate is now, first that exists:
--   1. the cookingDate column
--   2. the entry's own values.cookingDate (YYYY-MM-DD only)
--   3. the submission day in facility time (Africa/Johannesburg), for entries that are not bulk imports
--
-- Only the recordDate expression changes; columns keep name, type and place. No table rows change.

CREATE OR REPLACE VIEW "dry_cooking_pot" AS
SELECT r.id,
    r."parentId" AS "submissionId",
    p."jobNo",
    r."potNo",
    (r."position" + 1) AS "rowNo",
    COALESCE(
      p."cookingDate",
      CASE WHEN (p."rawJson"::jsonb #>> '{values,cookingDate}') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
           THEN (p."rawJson"::jsonb #>> '{values,cookingDate}')::date END,
      CASE WHEN p.source IS DISTINCT FROM 'bulk-import'
           THEN dry_local_date(p."submittedAt" AT TIME ZONE 'UTC') END
    ) AS "recordDate",
    p.status,
    p."submittedAt",
    r.process,
    r."abaloneKg",
    r."blanchSeaWater",
    r."blanchSaltKg",
    r."blanchBatchNumber",
    r."blanchStartTime",
    r."blanchStartingTemp",
    r."blanchPh",
    r."blanchEndTime",
    r."blanchEndTemp",
    r."cookingTime" AS "blanchTotalTime",
    r."cookSeaWater",
    r."saltKg",
    r."saltBatchNumber",
    r."startTime",
    r."startingTemp",
    r."cookPh",
    r."temp20MinAfter",
    r."timeOut",
    r."endOfCookingTemp",
    r."totalCookingTime",
    r."sugarKg",
    r."sugarBatchNumber",
    r."vinegarKg",
    r."vinegarBatchNumber",
    r."potNumberOld",
    r."cookingDateOld",
    r."blanchTempOld",
    r."blanchSeaWaterLtOld",
    r."cookSeaWaterLtOld",
    p."createdAt",
    p."updatedAt",
    r."legacyNoBlanching",
    (r."position" + 1) AS "seqNo",
    r."blanchTempC",
    r."blanchTime",
    r."potNoOld"
   FROM (sub_dry_cooking_row r
     JOIN sub_dry_cooking p ON ((p.id = r."parentId")));

-- Check: the 6 bulk jobs show no date (6 rows); DPR01206 shows 2026-12-02.
SELECT "jobNo", "recordDate" FROM "dry_cooking_pot" WHERE "recordDate" IS NULL ORDER BY "jobNo";
SELECT "jobNo", "recordDate" FROM "dry_cooking_pot" WHERE "jobNo" = 'DPR01206' LIMIT 1;
