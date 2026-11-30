# Drying Job Status Report — data spec

Purpose: one report that shows, per DPR drying job, where it is in the process and whether its numbers are complete. This file defines **what must be present and where each item is pulled from**. No code yet; the build happens in Claude Code.

Sources reviewed: `11. NOVEMBER 2026 - DRY Reports upgraded.xlsx` (manual workbook, one sheet per DPR job + Overall Summary + Weight per Size) and the app record defs `drying-process.json` (REC 7.4.1), `dry-cooking.json` (REC 7.4.0), `dry-monitoring.json`.

## 1. Report grain

One row per **job** (DPR number + drying code, e.g. `DPR01204` / `DA191126`). Job key in the app = `jobNo` (Job info section of REC 7.4.1). The workbook key is the sheet name / DPR number.

## 2. Status stages (the "status" column)

Derived from the movement stamps already in REC 7.4.1. Order matters.

| # | Stage | Derived from (app) | Workbook equivalent |
|---|-------|--------------------|---------------------|
| 1 | Received / intake | Job Info `intakeDate`, `jiIntakeWeight` | Harvest breakdown (B25:D30) |
| 2 | Out of salt | OOSW record (`salting-oosw`) | Out of salt weight B35 |
| 3 | Cooked | REC 7.4.0 `dry-cooking`: cooking date, cooked weight | Cooked animal count B42 |
| 4 | Steaming | REC 7.4.1 roster: count of steams, last `steamDate` | not in workbook |
| 5 | In drying room | `movedIntoDryRoom`, `dateIntoDryRoomAt` | not in workbook |
| 6 | In dry container | `movedIntoDryContainer`, `dateIntoDryContainerAt` | not in workbook |
| 7 | In grading room | `movedIntoGradingRoom`, `dateIntoGradingRoomAt` | not in workbook |
| 8 | Graded / dried size breakdown captured | Grading production logs (cultivated/ranched) | Dried size breakdown B58:B75 |
| 9 | Closed | Sign-off on REC 7.4.1 (`signoff-block`) | Actual dried weight present + yield calculated |

Status = highest stage reached. Also show **days in current stage** (today minus that stage's stamp) and flag jobs sitting in drying longer than a threshold (threshold to be set by the department — see open questions).

## 3. Columns the report must contain

| Column | Source (app) | Source (workbook) | Notes |
|---|---|---|---|
| DPR no. | job search / Job Info | sheet name, B1 | |
| Drying code | `jobNo` | E7 | normalise typos (e.g. `DA0926` on DPR01186) |
| Processed for | Job Info `jiProcessingFor` | B5 | **blank on every sheet today** |
| Harvest farm | `harvestFarm` | — | |
| Intake date | `intakeDate` | A25 | |
| Whole weight in (kg) | `jiIntakeWeight` | B30 | |
| Animals in (count) | intake record | D30 | |
| OOSW (kg / %) | OOSW record | B35 / C35 | |
| Cooked weight (kg) | REC 7.4.0 | — | |
| Cooked count | REC 7.4.0 | B42 | blank on most sheets |
| Steams done / last steam | roster rows | — | |
| No. of trolleys | `noOfTrolleys` | — | |
| Date into dry room / container / grading | movement stamps | — | |
| Dried weight (kg) | grading log totals | B75 | |
| Dried count | grading log | D75 | |
| Actual yield % | dried ÷ whole weight | B48 | target 11.5% (E11) |
| Drying efficiency | actual dried ÷ target dried | B47 | target = whole weight × 11.5% |
| B-grade % / C-grade % | grading log | B52 / B53 | |
| Counting errors | live − cooked/dried count | B44 | |
| Sign-off status | signoff block | — | |

## 4. Completeness flags (the useful part of a status report)

Per job, flag any of these:
- Missing intake weight/count
- Missing cooked weight/count
- Dried weight not captured, or captured as 0 (see below)
- Yield outside a sane band (workbook shows 5.3% to 16.4%)
- Counting error ≠ 0
- Missing `Processed for`
- Drying code malformed (not `DAddmmyy`)
- Stuck in a stage beyond the threshold
- Not signed off

## 5. Findings from the November workbook (current state, so you know what the report will first surface)

Cached values only, as last saved. Rerun in Excel to confirm.

- **DPR01205–DPR01217** are empty templates (13 sheets, no data).
- **DPR01203 and DPR01204** (17 and 19 Nov): intake captured, nothing dried yet, so yield cells show `#VALUE!`. Likely still in drying.
- **DPR01199–DPR01201 and DPR01196–DPR01198** (27 Oct to 12 Nov): intake captured but dried weight is 0, not blank. Either not graded yet or not entered. The report must treat 0 as "missing", not as a real zero.
- **Completed with yield**: DPR01186, 01188 to 01195. Yields range from 5.3% (DPR01191) to 16.4% (DPR01190), against a 11.5% target. DPR01191 and DPR01189 are low (5.3%, 8.1%); DPR01190 is high (16.4%) and worth checking for a capture error.
- **DPR01187 (rework)** shows dried 3,637.9 kg with no intake. Almost certainly a units or entry error.
- **DPR01202 (DARK)** shows dried 30.86 kg with no intake.
- **DPR01186** drying code is `DA0926`, not `DA290926`.
- **DPR01157 and DPR01038** look like small test/trial jobs (17 kg and 20 kg).
- Cooked count is filled only on DPR01194 and DPR01195.
- "Processed for" is blank on every sheet.
- Older sheets (DA260315 to DA180515, "Bergsig") use a different layout and are out of scope.

## 6. Where the data should come from going forward

Single source of truth = the Neon database, via the same snapshot pattern the app already uses.

1. Job + intake + OOSW: existing records already in the DB.
2. Cooked: REC 7.4.0 (`dry-cooking`).
3. Steaming and movements: REC 7.4.1 (`drying-process`) roster and movement stamps.
4. Dried weights and size breakdown: grading production logs. **Gap:** the workbook's size breakdown (Under 8 up to 55-80 g, B-grade, C-grade) needs mapping to the grading log fields. Confirm that those logs carry dried weight per size band.
5. The workbook becomes a legacy reference, not an input.

Report build options once the data is mapped (decide in Claude Code): a new read-only page in `public/` fed by an API endpoint, or a SQL view/export script. The endpoint route avoids the static-snapshot delay, since the report needs live job data.

## 7. Open questions for the department

1. Which job statuses should count as "open"? (Everything not signed off, or not graded?)
2. Time-in-drying threshold before a job is flagged (days)?
3. Target yield stays at 11.5% for all jobs, or does it vary by size/customer?
4. Is a dried weight of 0 ever valid? (Assumed no.)
5. Who is the audience: supervisors daily, or management weekly? Decides layout and whether it prints to PDF.
6. Should "Processed for" become mandatory at intake?

## 8. Assumptions made

- Scope assumed to be **all jobs in the November workbook**, not a single job or a date window.
- Stage list is inferred from the REC 7.4.1 movement fields; confirm it matches how the floor thinks about a job.
