-- REC 7.9.1 Chiller Temperature Monitoring: turn on the verification-comment field (2026-12-10)
-- Run in the Supabase SQL editor. Safe to re-run.
--
-- Adds "verificationCommentOnNc": true to the record's extraJson, so monitoring-log.js shows an
-- optional "Verification comment" field in the Verification panel, required only when a ticked
-- entry has a linked NC. Config-driven so water-monitoring / lha-water-monitoring can adopt it later
-- by running the same UPDATE with their recordKey.

UPDATE "RecordDefinition"
SET "extraJson" = COALESCE("extraJson", '{}'::jsonb) || '{"verificationCommentOnNc": true}'::jsonb,
    "version" = "version" + 1
WHERE "recordKey" = 'chiller-temperature-monitoring';

-- Verify:
SELECT "recordKey", "extraJson"->'verificationCommentOnNc' AS verification_comment_on_nc, "version"
FROM "RecordDefinition"
WHERE "recordKey" = 'chiller-temperature-monitoring';
