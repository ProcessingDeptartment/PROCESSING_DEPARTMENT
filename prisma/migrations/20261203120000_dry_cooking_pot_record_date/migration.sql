-- REC 7.4.0 Dry Cooking: give every pot a cooking date in the dry_cooking_pot view.
--
-- "recordDate" was p."cookingDate", but that column has been empty for every entry since the Job info
-- standardisation (18 Nov 2026) took cookingDate off the form: the cooking date is now the day the entry
-- was submitted. Entries from before then (and the bulk-imported ones, e.g. DPR01180 cooked 15 Sep but
-- uploaded 9 Oct) still carry their own cooking date inside the entry (rawJson values.cookingDate).
--
-- recordDate is now, first that exists:
--   1. the cookingDate column (empty today, kept in case it is filled again)
--   2. the entry's own values.cookingDate (YYYY-MM-DD only)
--   3. the submission day in facility time (Africa/Johannesburg); submittedAt is stored as UTC
--
-- Only the recordDate expression changes; every column keeps its name, type and place, so CREATE OR REPLACE
-- works and v_dry_job_weights (which reads this view) is untouched.
-- Read-only for the data: no table rows are changed.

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
      dry_local_date(p."submittedAt" AT TIME ZONE 'UTC')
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

-- Check: every pot now has a date; DPR01180 shows 2026-09-15, DPR01206 shows 2026-12-02.
SELECT "jobNo", process, "potNo", "recordDate" FROM "dry_cooking_pot"
WHERE "jobNo" IN ('DPR01180', 'DPR01206') ORDER BY "jobNo", "rowNo";
SELECT COUNT(*) AS pots_without_date FROM "dry_cooking_pot" WHERE "recordDate" IS NULL;
