-- REC 7.4.8 plan, Phase 0.3: the definition has a binCode roster column but the typed row table
-- did not. No backfill: there are no REC 7.4.8 entries yet (checked 2026-12-03).
ALTER TABLE "sub_dry_labelling_list_row" ADD COLUMN IF NOT EXISTS "binCode" TEXT;
