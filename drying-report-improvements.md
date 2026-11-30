# Drying Report: workbook metrics + data-quality flags

Brief for Claude Code. Keep the current page structure. This only adds to it.

**Files:** `public/pages/drying-report.html` (metrics, checks, job details: `buildReport()`, `render()`, `downloadCsv()`), plus two new job pages and a shared lib (section 0).
**No DB or record-def change is needed** for the items marked "available", for two reasons. (1) The new metrics and flags are calculated in the browser from fields that already exist: receiving, OOSW, REC 7.4.0 cooked weight and the grading logs (`driedWeightReceived`, `actualDriedWeight`, `actualGradedWeight`, `bGrade`). (2) The job details live in the `JobStatus` table (`prisma/schema.prisma`), which already has `grnNo`, `poNo`, `deliveryNoteNo`, `comments`, `additionalNrcsCans` and the `JobNrcsAgCode` AG-code rows. This brief only stops showing or requiring some of them, so the columns stay, unused (they are nullable). Drying vs canning is decided by the job-number prefix, not a new column. Items marked "gap" need a new field first (see section 4).
No `form-record.js` change, so no `?v=` bump there. When `public/lib/job-status.js` changes, bump its `?v=` in every page that loads it (grep for it).

## 0. Two job pages (drying and canning) + job details

**Decision (confirmed):** replace the single combined `public/pages/job-status.html` with two separate pages, `drying-job-status.html` and `canning-job-status.html`, instead of one page that hides fields by job type. Both pages call one shared lib so the close/reopen logic is written once.

### 0a. Job details fields per page

| Field (status-row key) | Drying page | Canning page | Required to close |
|---|---|---|---|
| GRN no. (`grnNo`) | yes | yes | yes |
| PO no. (`poNo`) | yes | yes | yes |
| Delivery note no. (`deliveryNoteNo`) | yes | yes | yes |
| Comments (`comments`) | yes | yes | no |
| NRCS AG codes (`nrcsAgCodes`) | no | yes | yes (canning, at least one) |
| Additional NRCS cans (`additionalNrcsCans`) | no | yes | no |

Removed from both pages: **Cost per kg** (`costPerKg`) and **Canning efficiency** (`canningEfficiency`). Cost per kg is dropped completely. Canning efficiency is a calculated figure, so it belongs on the report, not in Job Details (no formula defined yet: add it as a calculated row on `canning-report.html` once agreed, outside this brief). Values already saved in those keys, and any AG codes / NRCS cans saved on drying jobs, stay in the database untouched; they are just no longer shown or required.

### 0b. Shared lib (`public/lib/job-status.js`, on `window.JobStatus`)
- Add a per-type config, for example `JobStatus.TYPES = { drying: { prefixes: ['3DP','DPR'], required: ['grnNo','poNo','deliveryNoteNo'] }, canning: { prefixes: ['3CP','CPR'], required: ['grnNo','poNo','deliveryNoteNo', 'nrcsAgCodes(at least one)'] } }`. The prefixes come from the existing `isDryingJob()` / `isCanningJob()` in `job-status.html`.
- Move into the lib: `isDryingJob`, `isCanningJob`, `hasRequiredJobDetails(row, type)` (reads the config), `migrateNrcsShape(row)` (legacy `nrcsEntries` fallback), and the close / reopen / CSV helpers that the two pages share. `JobStatus.list(type)` returns only that type's jobs.
- The existing `saveDetails`, `close`, `reopen` calls stay as they are. The patch each page sends contains only its own fields.
- `hasRequiredJobDetails` no longer requires `comments` or `costPerKg`. A drying job is no longer blocked from closing for a missing AG code.

### 0c. The two pages
- Start from a copy of `job-status.html`, so layout, print, CSV, close/reopen and the "Add Job Details" modal behave as they do now.
- `drying-job-status.html`: only drying jobs. Modal has GRN, PO, delivery note, comments. "Reports" column links to `drying-report.html?job=...`. Modal subtitle lists the required fields for drying.
- `canning-job-status.html`: only canning jobs. Modal has GRN, PO, delivery note, comments, NRCS AG codes (add/remove rows), additional NRCS cans. "Reports" column links to `canning-report.html?job=...`.
- Remove the red required asterisk from the Comments label.
- Nav: add both pages to the page nav (`public/lib/page-nav.js`) and the home page. The old `job-status.html` becomes a small landing page with two links (or redirects), so bookmarks keep working. Grep `public/` for `job-status.html` links and update them; the "Job status" button in `drying-report.html` must point to `drying-job-status.html`, and `canning-report.html` to `canning-job-status.html` if it has the same button.
- Confirm that anything that selects open jobs on records (closed jobs are "no longer selectable on any record") still works; the close mechanism itself is unchanged.

### 0d. Drying report job details (`drying-report.html`)
Show a "Job details" block directly under the job header, before "Yield summary", from the status row already loaded (`JOB_STATUSES`, passed to `render()` as `statusRow`):
- Drying process for (`header.toBeProcessedFor`, already shown), GRN no., PO no., Delivery note no., Comments, and for closed jobs: closed at / by / note (the same fields the job list CSV uses).
- Show "—" for empty values. For an open job, show each missing required field (GRN, PO, delivery note) in amber with "Required before closing".
- Comments must print. Add a "JOB DETAILS" block to `downloadCsv()` with the same rows.
- Do not show NRCS AG codes or additional NRCS cans. Efficiency appears only as the calculated "Drying efficiency" row in the Yield summary (section 1), never as a job detail.
- The canning report keeps its own fields; check it still works after the shared-lib change.

## 1. New metrics in the "Yield summary" table

Add rows below the existing ones. Show "—" when an input is missing, never 0.

| Row | Formula | Inputs | Status |
|---|---|---|---|
| OOSW % of whole weight | `ooswKg / wholeWeight * 100` | already computed in `buildReport` | available |
| Target yield | 11.5 % (constant) | — | available. Put in one `TARGET_YIELD_PCT` const at the top of the script |
| Target dried weight (kg) | `wholeWeight * TARGET_YIELD_PCT / 100` | wholeWeight | available |
| Drying efficiency | `driedWeight / targetDriedWeight * 100` | driedWeight | available |
| Yield vs target | `actualYield - TARGET_YIELD_PCT` (pp, signed) | actualYield | available |
| Weight before grading (kg) | grading `driedWeightReceived` | grading logs | available |
| Weight after grading (kg) | grading `actualGradedWeight` | grading logs | available |
| Grading loss % | `(1 - after / before) * 100` | both above | available |
| B-grade % | `bGrade / driedWeight * 100` (per grade set, then combined) | grading `bGrade` | available |
| Average size dried (g) | `driedWeight / driedCount * 1000` | dried count | **gap** (no dried count captured) |
| C-grade % | — | — | **gap** (no C-grade field in grading log) |
| Live / cooked / dried counts, counting errors | — | live count exists in receiving (`totalAnimals`); cooked and dried counts do not | **gap** |

Pcs per size band is `weight / bandAvgWeight * 1000` in the workbook. Band averages: Under 8 = 8, 8-10 = 9.5, 11-13 = 12, 14-16 = 15, 17-20 = 18.5, 21-23 = 22, 24-25 = 24.5, 26-28 = 27, 29-31 = 30, 32-35 = 33.5, 36-39 = 37.5, 40-44 = 42, 45-50 = 47, 50-55 = 52.5, 55-80 = 55 (B and C grade = 17). Optional: add a "Weight share %" column (`weight / driedWeight`) to the Size grade table now, and "Pcs (calc)" as a second step.

Add the same rows to `downloadCsv()` so the CSV matches the screen.

## 2. Data-quality flags

Render a "Checks" panel under the Yield summary (use the existing `.warn` style; keep it `no-print` only for the amber advice text, but let the flag list print). Each flag is a short sentence plus the source record to fix.

| Flag | Condition | Message points to |
|---|---|---|
| Missing intake weight | `wholeWeight` null or 0 | REC 7.1.2 |
| Missing cooked weight | `cookedWeight` null | REC 7.4.0 |
| Missing OOSW | `ooswKg` null | REC 7.1.5 |
| Dried weight missing or zero | `driedWeight` null or `<= 0`. Treat 0 as missing | REC 7.4.3.1 / 7.4.3.2 |
| Yield out of range | `actualYield` outside **7 to 14 %** (make it a const; workbook jobs range 5.3 to 16.4 %, so confirm the band) | grading log + receiving |
| Yield below/above target by more than 2 pp | `abs(actualYield - target) > 2` | informational |
| Dried weight greater than cooked | `driedWeight > cookedWeight` | impossible, entry error |
| Cooked weight greater than whole weight | `cookedWeight > wholeWeight` | entry error |
| Grading weight mismatch | `abs(weightBeforeGrading - driedWeight) > 0.5 kg` | grading log |
| Dry stock variance | already shown: weight out vs REC 7.4.10. Surface it as a flag too | REC 7.4.6 |
| Missing movement stamps | graded but no `intoDry` or no `intoGrading` | REC 7.4.1 |
| No steams logged | entries exist, `steams.length == 0` | REC 7.4.1 |
| Drying time unusual | `dryingDays` null or `< 1` or above `MAX_DRYING_DAYS` (const, set by the department) | REC 7.4.1 |
| Job code format | `jobNo` not matching `^(DPR|3DP)\d+` | job entry |
| Job details incomplete | `!JobStatus.hasRequiredJobDetails(statusRow, 'drying')` (see section 0b) | Drying job status page, "Add Job Details" |

Behaviour:
- Each flag has a level: `error` (red: impossible or missing core number), `warn` (amber: out of band or variance), `info`.
- Show a one-line banner at the top of the report: "3 checks need attention" or "All checks passed". Clickable to scroll to the panel.
- Replace the existing "No data yet from..." line with these flags so the same message isn't shown twice. Keep the missing-records list as one of the flags.
- Put the flag list in the CSV export as a "CHECKS" block.
- Build flags in a pure function `buildChecks(rep)` that takes the object `buildReport` returns, so it can be unit-tested without the DOM.

## 3. Optional, same page: show flags on the job list

If wanted later: `drying-job-status.html` could show a small badge per drying job (count of error flags), reusing `buildChecks`. That needs the report data loaded for every job, so it is not in this change.

## 4. Gaps and decisions needed before building

1. **Dried and cooked animal counts.** Not in any record today. Needed for average size dried and counting errors. Options: add `cookedCount` to REC 7.4.0 and `driedCount` to the grading logs (DB change, then `export-record-defs.mjs`, then commit the JSON), or leave these metrics out.
2. **C-grade.** The workbook has it; the grading log does not. Add a `cGrade` field, or drop it.
3. **Target yield.** Confirm 11.5 % applies to every job.
4. **Yield band and max drying days.** Confirm 7 to 14 % and a day limit.
5. **Zero dried weight.** Assumed always invalid.

## 5. Test jobs

Check against the November workbook values:

| Job | Expect |
|---|---|
| DPR01190 (yield 16.4 %) | out-of-range flag |
| DPR01191 (5.3 %), DPR01189 (8.1 %) | out-of-range flag |
| DPR01192 (11.9 %), DPR01188 (10.3 %) | no yield flags |
| DPR01196 to DPR01201 (dried = 0) | "dried weight missing" error |
| DPR01203, DPR01204 (intake only) | missing dried weight, not a yield error |
| DPR01187 (rework, dried 3,637.9 kg, no intake) | missing intake + dried > whole |

Job details: open one drying job with no details saved (amber "Required before closing" on each field and a "Job details incomplete" flag), one open drying job with the three required fields saved, no comments and no AG code (must be closable, no flag), and one closed job (all fields shown, no flag). Open a canning job and confirm its form and close rule are unchanged. Confirm GRN, PO, cost per kg, delivery note and comments appear on screen, in print and in the CSV. Jobs whose details were only kept on the workbook sheets (not entered in the app) will show this flag until the details are entered via "Add Job Details".

Compare computed OOSW %, yield and efficiency against the workbook's Overall Summary for DPR01186 and DPR01188 to DPR01195.

## 5b. Re-check after the work (tick each before pushing)

1. Drying job, no details saved: Job details block shows amber "Required before closing" on GRN, PO and delivery note (not comments); the "Job details incomplete" flag shows.
2. Same job: Add Job Details form shows only the four drying fields (GRN, PO, delivery note, comments); no AG code, NRCS cans or canning efficiency. Saving the three required fields (no comments) lets the job close.
3. `canning-job-status.html`: lists only canning jobs; modal has GRN, PO, delivery note, comments, NRCS AG codes, additional NRCS cans (no cost per kg, no canning efficiency); cannot close without at least one AG code; canning report still loads.
3b. `drying-job-status.html` lists only drying jobs (`DPR`/`3DP`); neither page shows the other type's jobs. Old `job-status.html` links, nav entries and the report-page buttons all land on the right new page.
4. Drying report: new yield rows show "-" (not 0) when an input is missing; OOSW %, yield and efficiency match the workbook Overall Summary for DPR01186 and DPR01188 to DPR01195.
5. Checks banner count matches the flags in the panel; DPR01190, DPR01191 and DPR01189 trip the yield-range flag; DPR01196 to DPR01201 trip "dried weight missing".
6. Print / PDF and CSV carry the Job details block, the new metrics and the checks.
7. `job-status.js?v=` is the same new number in every page that loads it; hard refresh (Ctrl+Shift+R) and confirm in the Network tab.
8. Nothing was changed in `form-record.js` or the record-defs, so no export script run is needed (unless a gap field from section 4 was added: then run `node scripts/export-record-defs.mjs` and commit the JSON).

## 6. Out of scope

Cross-job summary table, stage and days-in-stage on the job list, new pages.
