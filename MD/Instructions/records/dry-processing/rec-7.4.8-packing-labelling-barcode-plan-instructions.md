# REC 7.4.8 Packing and Labelling Lists: smart entry and barcode plan

**For:** Claude Code
**Written:** 2026-12-03
**Records:** REC 7.4.8, REC 7.4.7, REC 7.4.9, Dry Export Pack Front Page, packing list
**Depends on:** REC 7.4.3.1 / 7.4.3.2 (grading), REC 7.4.5 (closed box inspection), Production Information NRCS (Dry)

---

## 0. How to use this file

- Run **one phase per Claude Code session**, in order. Do not start a phase until the previous one passes its acceptance tests.
- Phase 0 is a prerequisite. Barcode work built before it will not match boxes.
- Read `CLAUDE.md` and `MD/versioned-record-templates.md` first. REC records are controlled documents: any field change needs a revision bump, and old submissions must still render.
- Record definition changes: DB first, then `node scripts/export-record-defs.mjs`, then bump `?v=` on changed JS.
- Back up the database before any data migration. Never delete submitted records.
- Items marked **[DECIDE]** are in section 9. Use the stated default and say so in the worklog.
- Write a worklog to `MD/Worklogs/` at the end of each phase.

---

## 1. Goal

Enter each fact once. A labelling list should be built by **scanning boxes**, not by typing rows.

| REC 7.4.8 field | Today | Target |
|---|---|---|
| Box no. | typed | auto sequence in scan order |
| Grade range | picked | from the box |
| Box code | typed | the scan |
| NRCS AG code | typed | suggested from the box's job(s), confirmed |
| Weight | typed | from REC 7.4.5 nett weight |
| Bin code | typed | equals box code, hidden |
| Nett weight (header) | typed | sum of rows |
| Customer, address, flight, AWB, ETD | typed | from the sales order; flight, AWB and ETD stay editable |

For a 38-box shipment (the EXP-4910 example), that is up to 228 row entries (38 x 6) reduced to 38 scans plus AG code confirmation.

---

## 2. Current state (read from the repo on 2026-12-03)

- `dry-labelling-list` (REC 7.4.8, revision start 2): header `customer`, `flight`, `address`, `airwaybillNr`, `etd`, `nettWeight`; roster `boxNo`, `gradeRange`, `boxCode`, `agCode`, `weight`, `binCode`; `batchField: agCode`.
- `closed_box` already holds one row per full box (code, job, size grade, 7.4.3 weight, 7.4.5 inspection, packing date). **This is the box master. Extend it; do not create a second one.**
- `stock_link` holds `job -> bin` edges. Box code = bin code (confirmed 2026-10-01).
- `src/box-report.js` already joins boxes to 7.4.8 rows by box code.
- `public/lib/barcode-scan.js` has a one-shot camera scanner. `src/barcode-trace.js` has link, scan, split and history APIs. Both are administrator-only.
- Related designs: `MD/Instructions/ui-ux/barcode-scan-to-log-system-instructions.md` (box format `AGA-BOX-[YEAR]-[SEQUENCE]`) and `bartender-argox-label-printing-instructions.md`.
- Sales produces per-shipment files (`EXP-####`: packlist, labelling list template and others). `MD/06` records that production completes these in this system, and that import was left to be scoped.

### Live database check (Supabase, read-only, 2026-12-03)

This is a **first-time setup**.

| Item | Result |
|---|---|
| `KeyValue` keys | 599, last saved 2026-12-03 07:23 (UTC as stored) |
| `formrecord:grading-production-log-cultivated` | length 2 (empty), no full boxes, last saved 2026-12-02 |
| `formrecord:grading-production-log-ranched` | no key |
| `formrecord:closed-box-inspection` | no key |
| `formrecord:dry-labelling-list` | no key |
| `closed_box`, `stock_link` | 0 rows |

So there are no boxes, inspections or labelling lists to migrate. Not checked: table columns, definition rows, other 7.4.x keys.

---

## 3. Phase 0: fix the foundations

### 0.1 Box codes on the server do not match the codes on screen (blocker)

- `form-record.js` builds the code with the definition's `codeMap` and 2-digit padding: `1720-25`.
- `src/closed-box.js` and `src/stock-link.js` build it from the raw grade label: `17G-20G-25`.
- Ranched grades and `Dark` / B grades have their own `codeMap` entries (`5180`, `dku100`, `u50B`); the migration and tests must cover both grading logs.
- Reproduced by running both `extractBoxes` and `extractEdges` on a sample row with `sizeGrade: "17g-20g"`.
- Effect: a typed or scanned `1720-25` will not match `closed_box` or `stock_link`.

Do:
1. Re-run the read-only counts in section 2. If `closed_box`, `stock_link` and the keys above are still empty, **no data migration is needed**: fix the code only. If any now hold data, stop and report before changing anything.
2. Create one shared server function for box codes, driven by the same `deriveJoin.codeMap` and `pad` as the page. Canonical form: the on-screen code, upper-cased (`1720-25`, `1720B-02`).
3. Add tests proving page and server produce the same code, so this cannot drift again.
4. Do this before the first full box is saved in 7.4.3.

### 0.2 Grading definition snapshots are not valid JSON

`public/data/record-defs/grading-production-log-cultivated.json` and `-ranched.json` fail to parse (trailing comma after `"bGradePrefix"`). Find the cause in the DB `extraJson` or the export script, fix at source, re-export. Add a check to the export script that parses every file it writes.

### 0.3 Smaller defects

- Prisma model `Sub_dry_labelling_list_Row` has no `binCode` column although the definition has the field. Add it. No backfill is needed while there are no 7.4.8 entries.
- Dry Export Pack Front Page labels the labelling list "REC 7.4.6". It is REC 7.4.8.
- The live database is **Supabase Postgres** (confirmed by Michaela, 2026-12-03). Correct any Neon references in `CLAUDE.md` (overview, record-definition flow, common tasks, which point to `console.neon.tech`). Check that `DATABASE_URL` points to Supabase before any query or migration.

### 0.4 Size grades do not line up

7.4.8 offers `30-40g` to `350-500g` and `Wild`. Cultivated grading (7.4.3.1) offers `Under 8g` to `60g+` plus B grades. Ranched grading (7.4.3.2) offers `Under 50g`, `51-80g`, `81-100g`, `101-150g`, `151-200g`, `200g+`, two `Dark` grades and B grades. The 7.4.8 list matches neither. Sales codes seen: `DRYJ1720`, `DRYJ3639`, which match grading codes `1720` and `3639`.

Create one `size_grade` reference table: source (cultivated or ranched), grading label, grade code, B-grade flag, sales product code (nullable), active. All dropdowns and imports read from it. Do not guess sales codes beyond what is confirmed. No live 7.4.8 entries exist, so the old options can be replaced outright. **[DECIDE D1]**

**Acceptance:** a box closed in 7.4.3 has the identical code on screen, in `closed_box`, in `stock_link`, in the 7.4.5 list and in the 7.4.4 report. All definition files parse.

---

## 4. Phase 1: box master and opening stock

### 4.1 Permanent box identity

Box codes are currently derived from position in the `fullBoxWeight` list, so removing or undoing a box can shift or reuse a code. That is unsafe once labels are printed.

Add to `closed_box`:

| Column | Purpose |
|---|---|
| `barcode_value` (unique) | `AGA-BOX-YYYY-NNNNN`, issued once by the server, never reused |
| `label_printed_at`, `label_print_count` | print history |
| `voided_at`, `voided_by`, `void_reason` | replaces deletion |
| `origin` | `grading` or `opening_stock` |

Rules: after a label is printed or a box is inspected, it cannot be removed or renumbered, only voided with a reason. Each box keeps a stable id in the 7.4.3 roster data so re-sync matches on id, not position.

### 4.2 Box status (derived, never typed)

`closed -> inspected (approved or failed) -> in safe -> allocated -> labelled (list submitted) -> verified -> dispatched`, plus `voided` and `presale due`.

### 4.3 Opening stock

First-time setup: the system holds no boxes. Preset start bin numbers in the cultivated grading definition suggest numbering continues from earlier work, so load any boxes physically in the safe before first use. **[DECIDE D10]** Confirm the preset start bin numbers and start weights match the floor.

Boxes already in the safe may predate `closed_box` (grading bins start from preset numbers). Add an admin page to load them by paste from Excel: box code, size grade, nett weight, packing date, job number(s), inspected yes/no. Show a preview with errors, then commit. Mark `origin = opening_stock`.

### 4.4 Stock view

One screen: boxes in the safe by size grade, with count, kg, age and status. This is what the packer picks from.

**Acceptance:** undoing a printed box is refused; voiding keeps history; opening stock appears in the view; a duplicate code is rejected.

---

## 5. Phase 2: smart REC 7.4.8 (works without a scanner)

### 5.1 New data

- Header: `exportNo` (`EXP-####`). Change `batchField` to `exportNo`, keeping `agCode` and every box code searchable in traceability.
- `shipment_order_line`: export no., size grade, boxes required, kg required (nullable).
- `box_allocation`: box id, submission id, export no., box no., AG code, allocated by/at, released at/by/reason. **Partial unique index on box id where released is null**, so two lists can never hold the same box.

### 5.2 Screen flow

1. **Shipment:** enter or pick `EXP-####`. Customer and address prefill from the order, or from the last list for that customer.
2. **Order:** paste lines from the sales packlist (size, quantity). Show a preview, map sales codes through `size_grade`.
3. **Pack:** one large input, always focused. Type, pick or scan a box code. The row fills itself.
4. **Progress:** per size line "required / added / remaining", running box count and kg.
5. **Suggest:** "Fill from stock" proposes the oldest eligible boxes per size. The packer still scans each one to confirm it is physically there.
6. **Review and submit:** exceptions listed first, then the existing sign-off.

Tablet layout: compact table rows, newest on top, undo on the last row. Autosave the draft after each box.

### 5.3 AG code

Look up the box's job(s) in `stock_link`, then the AG code on Production Information NRCS (Dry). One distinct code: prefill, marked "suggested". Several or none: the user chooses or types. Allow "apply to all boxes from this job". **[DECIDE D2]**

### 5.4 Validation (server side, in a new `src/labelling-list-guard.js`, following the pattern of `src/dry-stock-guard.js`)

| Check | Result |
|---|---|
| Box already allocated to another list | block, name that list |
| Box voided | block |
| Same box twice on this list | block |
| Box failed 7.4.5 inspection | block |
| Box not yet inspected | block on submit, allow in draft **[DECIDE D3]** |
| Box changed after inspection | block until re-inspected |
| Packed more than 2 months ago, no presale inspection since | block on submit (SOP 56) |
| Size grade not on the order, or line over-filled | block unless a reason is given |
| Box code unknown to the system | warn, require reason, flag on the report (matches the 2026-10-01 "warn, not block" decision) |
| AG code missing | block on submit |
| Row weight differs from 7.4.5 nett | warn, require reason |
| Count or kg short of the order | warn on submit |

The browser runs the same checks for instant feedback. The server decides.

### 5.5 Presale inspection

SOP 56 requires, for boxes stored over 2 months: open, record batch and job number, size and quality grade, total weight, photo, reseal. Build it as a short form opened from the blocked row, stored against the box. Confirm whether it needs its own REC number. **[DECIDE D4]**

### 5.6 Corrections

Removing a box from a draft releases it. After submission, changes go through the existing edit-submitted-record flow with a reason; the allocation history is kept.

**Acceptance:** build a 38-box list by typing only codes and confirming AG codes; two tablets cannot allocate the same box; every block in the table has a test; the printed list matches the screen.

---

## 6. Phase 3: barcodes and labels

### 6.1 What is encoded

- Barcode holds `barcode_value` only. All details are looked up, so a correction never makes the barcode itself wrong.
- Print the box code in large human-readable text beneath it.
- Code 128, or QR if the label is too small. Both are already enabled in the camera scanner.
- Register each box in `TraceBarcode` with one `BarcodeJobLink` per contributing job, so existing history and batch-trace pages work.

### 6.2 Printing

- SOP 56 label details: bin code, size grade, production date, job number, establishment code. The user confirms these on screen before printing.
- Start with a BarTender CSV export (single box and batch), which works on any edition. Add the automatic print queue later if the edition supports it. Authenticate the print agent with a server-side secret from an environment variable, never one committed to the repo.
- Print at box close in 7.4.3. Reprints require a reason and increment the count.
- Print labels for all opening stock.
- Whether the export/NRCS label is a second label printed from the 7.4.8 list: **[DECIDE D5]**

### 6.3 Scanning

- **Primary: USB or Bluetooth scanner in keyboard mode** with Enter suffix. Fast, reliable, no camera permission.
- **Fallback: camera.** Extend `barcode-scan.js` with a continuous mode: stays open, ignores the same code for 3 seconds, shows each result.
- Different sound and colour for accepted and rejected. A rejected scan never adds a row and never needs a dialog dismissed before the next scan.
- Accept `AGA-BOX-...` or a typed box code.
- Log every scan: value, user, device, time, page, accepted or reason.
- Preload eligible boxes when the shipment opens so checks are instant even if the API is slow to wake; queue saves and show "not yet saved" clearly. The server still validates before submit.

### 6.4 Access

Barcode API and scan button are administrator-only today, based on a role header that `barcode-trace.js` itself describes as not strong authentication. Before packers use it, add a packing permission enforced from the real login session on the server. **[DECIDE D6]**

### 6.5 Scan points

| Where | Scan does |
|---|---|
| 7.4.3 box close | print label |
| 7.4.5 inspection | jump to that box's card |
| 7.4.8 packing | add box to list |
| 7.4.7 labelling check | tick off box as label-checked |
| 7.4.9 transfer | count boxes out, flag missing or extra |
| Anywhere | show box passport: jobs, weights, inspection, shipment |

**Acceptance:** test on the real printer, scanner and tablet; 38 consecutive scans without touching the screen; damaged label can be typed; wrong-size, duplicate and uninspected boxes are refused audibly.

---

## 7. Phase 4: records that fill themselves from the list

### 7.1 REC 7.4.7 Labelling of Dry Boxes

Add "Pick labelling list". Prefill client name, address, box quantity, product description and job number(s).

Beside each of the four checks show the evidence:

| Check | Evidence shown |
|---|---|
| AG code matches inspection report | list AG codes against NRCS record, mismatches highlighted |
| Size range correct across boxes | distinct sizes against order lines |
| Box count matches packing list | scanned in label check against order total |
| Address on label matches packing list | order address, for visual comparison with the label |

**Never pre-tick a check.** The inspector answers it. Keep the three inspector sign-offs.

### 7.2 Packing list

Generate it from the same allocation data (box no., box code, size, nett kg, AG code, totals, export no.) as print/PDF and XLSX. No second data entry. Matching the sales layout exactly needs a sample file. **[DECIDE D7]**

### 7.3 REC 7.4.9 and Dry Export Pack Front Page

- 7.4.9: pick the list, prefill box count, scan boxes out, show any missing. Transferred by and received by stay manual. Support one transfer covering several jobs.
- Front page: pick by `EXP-####`; prefill box count and packing date; link the 7.4.8, 7.4.7 and 7.4.9 submissions with their verification status. Keep uploads for health certificates and signed packing lists.
- 7.4.4 report: fill `exportInvoiceNo`, which `box-report.js` currently always returns as null.

**Acceptance:** from one submitted list, 7.4.7, 7.4.9, the front page and the packing list need no retyping of customer, counts, weights or codes; box count agrees across all of them.

---

## 8. Phase 5: sales file import, then integration

1. Upload the sales `Packlist.xlsx` (or labelling list `.docx`) in the browser. Parse into header and order lines, preview, user confirms. Never save automatically.
2. Build the parser only from real sample files from at least three customers. Unrecognised layout: say so and fall back to paste.
3. Do not read the `export-manager` network share from the app.
4. Later: sales application posts orders to an authenticated API endpoint; same preview and confirm step. Align with `MD/04_ERP-Integration.md`.

---

## 9. Decisions for Michaela

| # | Question | Default to build |
|---|---|---|
| D1 | What are the current 7.4.8 grade ranges (30-40g and up, Wild)? What is the full list of sales product codes? | one reference table; old values kept as legacy; sales codes editable by admin |
| D2 | What determines a box's NRCS AG code, especially for a box blended from several jobs? | suggest only, user confirms |
| D3 | May an uninspected box ever go on a submitted list? | no |
| D4 | Does presale inspection need its own REC number? | form stored against the box until numbered |
| D5 | Is there one label per box, or an internal label plus an export label? What is on each? | one internal label with the SOP 56 details |
| D6 | Who may scan and allocate boxes? | packing and QC roles plus admin |
| D7 | Provide sample packlist, labelling list and current box label | generic layout until supplied |
| D8 | Which BarTender edition, label size and scanner model? | CSV export, Code 128, keyboard-mode scanner |
| D9 | Can a shipment have several labelling lists, or a list cover several `EXP` numbers? | one export no. per list, several lists per export no. allowed |
| D10 | Are there boxes in the safe now, and are the preset start bin numbers and weights current? | build the opening stock loader |

---

## 10. Build order and value

| Phase | Delivers | Needs hardware |
|---|---|---|
| 0 | codes match; data trustworthy | no |
| 1 | reliable box stock | no |
| 2 | most of the typing removed | no |
| 3 | scan to pack | scanner, label printer |
| 4 | no retyping in linked records | no |
| 5 | order arrives prefilled | sample files |

Phases 4 and 2 give value even if barcode hardware is delayed; Phase 4 may be run before Phase 3.

---

## 11. Rules for every phase

- Server is the authority for allocation, box identity, timestamps and user.
- Nothing is hard-deleted. Void or release with a reason.
- Normalise codes (trim, upper-case) with one shared function.
- Submitted records stay locked and audited.
- Time zone for stamped dates: Africa/Johannesburg.
- Test data uses clearly marked test jobs and is removed afterwards. Do not test on production data.
- Note any free-tier limit met (API sleep, database size, image storage for presale photos) for `MD/paid-plan-proposal.md`.

---

## 12. Session prompt

> Read `CLAUDE.md` and `MD/Instructions/records/dry-processing/rec-7.4.8-packing-labelling-barcode-plan-instructions.md`. Implement **Phase 0 only**. Start by re-running the read-only counts in 0.1; stop and tell me if any box data now exists.
