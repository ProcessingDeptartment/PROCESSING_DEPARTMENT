# REC 7.4.8 plan: Phase 0 worklog

**Date:** 2026-12-03
**Plan:** `MD/Instructions/records/dry-processing/rec-7.4.8-packing-labelling-barcode-plan-instructions.md`, section 3
**Status:** code done and tested, nothing committed. Waiting on the SQL run in Supabase, then a selective re-export (section 6).

---

## 1. Read-only counts (0.1 step 1)

New script `scripts/check-box-data-counts.mjs` (`node --env-file=.env scripts/check-box-data-counts.mjs`, writes nothing). Run 2026-12-03 against `aws-1-eu-central-1.pooler.supabase.com`:

| Item | Result |
|---|---|
| `KeyValue` keys | 599, last saved 2026-12-03 07:23 UTC |
| `formrecord:grading-production-log-cultivated` | length 2, 0 entries, 0 full boxes |
| `formrecord:grading-production-log-ranched`, `closed-box-inspection`, `dry-labelling-list` | no key |
| `closed_box`, `stock_link` | 0 rows |

Same as the plan, so no data migration and no backup were needed. Code fix only.

## 2. Finding: the grading definitions were not live

This is bigger than the plan's "trailing comma" note.

- On 1-2 Dec 2026 the grading log JSON files were **hand-edited** (short codes and zero padding, start bin numbers, B sub-grades, `wholeWeightYield`, the 7.4.10 autofill). None of it was written to the database. The root `CLAUDE.md` told Claude to hand-edit the JSON when the export could not run; that is the root cause.
- Commit `9f87ae71` (2026-12-02) left a trailing comma, so both files have failed to parse since then. `api-backend.js` then falls back to the live API, which serves the **database** definition (version 25). So the live 7.4.3.1 and 7.4.3.2 pages have been showing the old layout: no `codeMap`, one "B-grade" option, no start bins.
- No grading entries exist, so nothing was recorded against the wrong layout.
- A comparison of every committed definition with a fresh export found **five more** files that differ from the database: `abalone-receiving`, `dry-cooking`, `dry-monitoring`, `drying-process` and `salting-oosw`. I did not change them. **A plain `node scripts/export-record-defs.mjs` would overwrite those five with the database versions.** See section 6.

## 3. What changed

### 0.1 Box codes match: one rule for page and server
- `src/box-code.js` (new): `joinCode` is the page's `deriveJoin` logic. `boxCode(rule, row, k, n)` and `openBinCode` read `codeMap` and `pad` from the same `public/data/record-defs/<key>.json` the page reads. Canonical form is the on-screen code, upper-cased: `1720-25`, `1720B-02`, `DKU100-03`. If a definition has no code column it throws, so a box is never stored under a guessed code.
- `src/closed-box.js` and `src/stock-link.js` use it for full boxes and for the open bin.
- `public/lib/form-record.js`: the "Full box" sheet built its own code (its own map and padding). It now calls `computeRowDerived` on the bin code column, so the sheet and the bin code are the same function. Cache version bumped to `?v=200` in every page that loads it (227 references, including `print-entry.html`; some pages were still on 183).
- Tests: `scripts/test-box-code.mjs` (new) takes `computeRowDerived` out of `form-record.js` and compares it with the server for every option of both grading logs, including B and Dark grades, at several bin numbers (1,248 box codes). It also checks that `closed_box` and `stock_link` give the same codes for one entry, and fails if the box sheet stops using `computeRowDerived`. `test-stock-link`, `test-box-inspection` and `test-recall-boxes` hard-coded the old `8G-10G-1` codes; they now use `0810-01`.

### 0.2 Definition JSON
- Trailing comma removed from both grading JSON files (the only edit), so the intended layout goes live on deploy and the server can read the code rule.
- **Fixed at source:** `rec-7.4.8-phase0-definitions.sql` (repo root) brings both database definitions up to that JSON and bumps them from version 25 to 26. It was made by the new `scripts/def-json-to-sql.mjs`, which works out the row changes and then runs them through the real `assembleRecordConfig()`. It writes no SQL unless the result exactly equals the target JSON. Each block stops if the definition is no longer version 25. Removed rows: `bGradeTotalWeight` and `bGrade` (replaced by `bGradeTotal` in the JSON). New rows: `startBinNo`, `bGradeTotal` and `wholeWeightYield`.
- `scripts/export-record-defs.mjs` now reads back and parses every file it writes, and stops if one fails. It also checks every `.json` in the output folders, which catches hand edits, and exits 1 if any fails.

### 0.3 Smaller defects
- `binCode` added to `Sub_dry_labelling_list_Row`, with migration `20261203090000_labelling_list_bin_code` (`ADD COLUMN IF NOT EXISTS`). No backfill.
- Dry Export Pack Front Page: "REC 7.4.6 Dry Labelling List" changes to "REC 7.4.8" in both labels. This is in the same SQL file and moves the definition from version 25 to 26. The JSON changes when it is re-exported.
- `CLAUDE.md` and `MD/CLAUDE.md`: Neon is now Supabase in the overview, diagram, tables heading, "add a field" step and `DATABASE_URL`. The hand-edit instruction is replaced with "never hand-edit", plus a pointer to `def-json-to-sql.mjs`. Also corrected: there is no `RosterColumnDef` table; roster columns are `RecordFieldDef` rows with `parentFieldKey = '@roster'`.
- `DATABASE_URL` in `.env` points to the Supabase pooler, checked before every query.

### 0.4 `size_grade` reference table
- Prisma model `SizeGrade` plus migration `20261203090100_size_grade` (table and seed). It has 58 rows: 32 cultivated and 16 ranched, taken from the grading `codeMap`, with `grade_code` = the box-code prefix and the B flag from `bGradePrefix`. The other 10 rows are the old 7.4.8 ranges, kept as `legacy-7.4.8` and inactive.
- Sales codes: only `DRYJ1720` and `DRYJ3639`, the two confirmed ones. Everything else is null.
- `scripts/test-size-grade-seed.mjs` fails if the seed drifts from the grading options or the box-code rule.
- Not done in Phase 0: dropdowns do not read from the table yet. The 7.4.8 grade column is replaced by "from the box" in Phase 2, so wiring the old dropdown now would be wasted.

### Decisions taken by default
- **D1:** one reference table, old 7.4.8 values kept as inactive legacy rows, and only the confirmed sales codes. Admin editing comes later.

## 4. Tests run (all pass)

`test-box-code`, `test-size-grade-seed`, `test-stock-link`, `test-box-inspection`, `test-recall-boxes`, `test-box-report`, `test-validate-submission` (8/8), plus `prisma validate`. Every file in `public/data/record-defs` and `snapshots/` parses.

Not tested: the change was not checked in a browser. A local server would write to the live Supabase database, because grading pages autosave drafts. The parity test covers the box sheet code path.

## 5. Acceptance (plan section 3)

| Check | Status |
|---|---|
| Same box code on screen, in `closed_box`, `stock_link`, 7.4.5 and 7.4.4 | Proven by tests: 7.4.5 and 7.4.4 read `closed_box` and `stock_link` codes. Live only after deploy. |
| All definition files parse | Yes |
| DB definitions match JSON | After the SQL is run and the selective re-export is done |

## 6. To finish

1. Run `rec-7.4.8-phase0-definitions.sql` in the Supabase SQL editor (3 transactions).
2. Re-export to a temp folder only (`RECORD_DEFS_OUT=<tmp>`), then copy just `grading-production-log-cultivated.json`, `grading-production-log-ranched.json` and `dry-export-pack-front-page.json` (plus their `_v26` snapshots) into `public/data/record-defs/`. Run the full export (which also stores the v26 revision rows) only after the five out-of-sync definitions in section 2 are settled.
3. Commit and push. On deploy the API applies the two new migrations (`prisma migrate deploy`).
4. Before the first full box is saved, confirm the preset start bin numbers (D10).

## 7. Free-tier notes

None met in this phase.
