# B-Grade Grading Log — Setup Notes

## Current state (as of 2026-12-02)

The stopgap B-grade fields have been removed. The grading log will be set up properly once the B-grade workflow is organised per size grade.

---

## DB cleanup required (run in Supabase)

The following columns were added during the stopgap and must be dropped:

```sql
ALTER TABLE "sub_grading_production_log_cultivated"
  DROP COLUMN IF EXISTS "bGradeTotalWeight",
  DROP COLUMN IF EXISTS "bGradeBoxesMade",
  DROP COLUMN IF EXISTS "bGradeEndWeight";

ALTER TABLE "sub_grading_production_log_ranched"
  DROP COLUMN IF EXISTS "bGradeTotalWeight",
  DROP COLUMN IF EXISTS "bGradeBoxesMade",
  DROP COLUMN IF EXISTS "bGradeEndWeight";
```

---

## What to set up when B-grade is organised

For each B-grade size grade, the roster already handles per-size-grade tracking using the same structure as regular grades:

| Field | What it captures |
|-------|-----------------|
| `binWeightStart` | B-grade start weight for this size (auto-carried from previous session's `finalBinWeight` via carryPrev) |
| `fullBoxWeight` entries | Full boxes packed from this B-grade size |
| `finalBinWeight` | B-grade end weight remaining in bin after session |
| `gradedWeight` | Net weight packed (computed: boxes + final − start) |

**First time a B-grade size is used:** user manually enters `binWeightStart`. After that it carries forward automatically.

**Computed totals already in place (Size grade weights section):**
- `bGradeTotal` — sum of `gradedWeight` for all B-grade bins

---

## Cultivated default binWeightStart values

Default `binWeightStart` values exist for regular sizes. When B-grade sizes are in regular use, add defaults for each B-grade size to `grading-production-log-cultivated.json` under `binWeightStart.carryPrev.defaults`. Ranched has no defaults (always carries from previous session).
