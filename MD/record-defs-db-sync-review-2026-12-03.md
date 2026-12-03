# Record definitions out of step with the database: review before fixing

**Date:** 2026-12-03
**SQL:** `record-defs-sync-2026-12-03.sql` (repo root). Do not run it until this review is agreed.

## How it fits together

Each record has its layout (fields, labels, options) in three places:

| Copy | Used by |
|---|---|
| The **file** `public/data/record-defs/<record>.json` | The live page. This is what people see and fill in. |
| The **database** definition | The server: checking submissions, filling the typed tables, and a backup for the page if the file fails to load. Running the export copies it over the file. |
| The **archive snapshot** `snapshots/<record>_v<N>.json` | Archived PDFs, chosen by the date the record was started |

They should all be the same. For the five records below they are not.

## The rule used

**What people see today is the reference.** For four records the file is right and the database is behind, so the SQL brings the database up to the file. **Nothing changes on screen.** For dry-cooking it is the other way round (see section 5).

Every SQL change was generated and then checked by `scripts/def-json-to-sql.mjs`. The script rebuilt each layout from the rows as they will be after the SQL and confirmed it is exactly the live file. The column types were also checked against the live Supabase tables (read-only).

---

## 1. Abalone Receiving (REC 7.1.2): database v22 to v23

| Difference | Where it came from | Right side |
|---|---|---|
| Job number field: picking the prefix (3CP, CPR, 3DP, DPR) fills "To be processed for" with Can or Dried | Added to the file 1 Dec (`a1586c0e`) | **File** |

- **On screen:** no change. This already works today.
- **Server:** no change. The server does not use this setting.

## 2. Dry Monitoring (REC 7.4.2): database v31 to v32

| Difference | Where it came from | Right side |
|---|---|---|
| Cooking date and No. of trolleys: the database still has "unlock the field when the source record is missing"; the file removed it | Removed from the file on purpose 24 Nov (`b23143d1`, "remove unlockWhenMissing") | **File** |
| Order of the hidden score fields (worst / total / batch status / over- and under-drying) | File re-sorted during the 17-18 Nov job info standardisation | **File** |

- **On screen:** no change.
- **Server:** no change in what is stored. Only the stored field order changes.

## 3. Drying Process (REC 7.4.1): database v38 to v39

| Difference | Where it came from | Right side |
|---|---|---|
| Job info autofill: the database fills `jiReceivedFrom` and `jiReceivingDate`, which no longer exist on the form. The file fills `harvestFarm` and `intakeDate`, the current field names. | File corrected 19 Nov (`666614e4`); the database fields were renamed but its autofill was not | **File** |

- **On screen:** no change.
- **Server:** the server will now correctly treat Harvest farm and Intake date as job info, copied from REC 7.1.2 and not stored again per record. The drying table has no columns for them, so nothing stored changes. A "column missing" warning in the API log goes away.

## 4. Salting (OOSW) (REC 7.1.5): database v23 to v24

The database for this record is damaged. When the "Process details" section was deleted (19 Nov), the field rows were not renumbered. They now point at the wrong section, so the database copy of this form has **no table columns at all**. There is also an orphaned duplicate "Total OOSW (kg)" row.

| Difference | Where it came from | Right side |
|---|---|---|
| Table columns: the file has "OOSW weight (kg)" and "Total OOSW (kg)"; the database has none (rows misplaced) | Section deletion 19 Nov (`6c513a67`) | **File** |
| Size range and size-range whole weight: still in the database (misplaced); removed from the file | Removed on purpose 26 Nov (`bd3f7795`) | **File** |
| Autofill restricted by size range: in the database, removed from the file | Same commit | **File** |

What the SQL does:
- moves "OOSW weight" back under the table
- adds "Total OOSW" to the table, as on the page
- deletes the misplaced Size range and Whole weight rows and the orphaned duplicate "Total OOSW" row
- removes the size-range restriction from the autofill.

No submitted data is touched: these are layout rows only.

- **On screen:** no change.
- **Server:** OOSW weights will start being saved into the typed table `sub_salting_oosw_row`, which they are not today. Entries are always kept in full anyway, so nothing has been lost.

---

## 5. Dry Cooking (REC 7.4.0): no SQL; file restored from the database 2026-12-03

**Decided 2026-12-03:** Michaela confirmed the limits are correct. `public/data/record-defs/dry-cooking.json` was replaced with the database export; it is byte-identical to the export. Exactly these things changed: units on 9 columns, limits on 4 columns, read-only on 13 columns, and the 35 ignored `position` numbers removed. Nothing else. The archive snapshot `dry-cooking_v29.json` was not touched (see section 6). Live once pushed.

Here the **database is right and the file is a damaged copy.** On 18 Nov an export came out with the cooking table empty, and on 23 Nov a Claude session rebuilt the table columns by hand in the file (`70ef386e`, `a047d8bf`). That rebuild dropped:

| Lost from the live form | In the database |
|---|---|
| Units on the number fields (°C, kg) | Yes |
| **Field limits with red highlighting** (field specs): blanching temperature 85 to 95 °C (red plus warning bubble); start temp, temp 20 min after and end-of-cooking temp 44 to 56 °C (red only). None of them block the form or raise an NC. | Yes (spec table, versions 1 and 2) |
| Read-only on the old "legacy" columns (blanch start time, pot no. old, etc.) | Yes |

It also added `position` numbers, which the form ignores.

**The fix** is to re-export just this one file from the database. **This does change the live form:** units appear, out-of-range temperatures turn red, and the legacy columns become read-only. That is how it worked before 23 Nov.

**Please check before we do it:** are those limits still correct? In particular, is **44 to 56 °C** right for the cooking-stage temperatures? Once the file is restored, operators will see red against those numbers.

---

## 6. Separate problem found: archived PDFs since 18 Nov

Archived PDFs use the archive snapshot for the date the record was started. For records started on or after 18 Nov, those snapshots match **neither** the page nor the database:

| Record | What the archive layout gets wrong |
|---|---|
| Dry Cooking | **No cooking table columns at all**, so archived PDFs probably show no pots or temperatures |
| Salting (OOSW) | Still has Size range, Whole weight and Process details; no OOSW weight column |
| Drying Process | Old job info field names, so Harvest farm and Intake date are probably blank on the PDF |
| Dry Monitoring | Minor: the unlock setting only |
| Abalone Receiving | Matches the database; only the prefix fill is missing (no effect on print) |

The SQL above does not fix this. Running the export afterwards makes a new snapshot that is correct for records started from that day. Earlier records still point at the old snapshot. Fixing them means correcting those snapshot files and re-archiving the affected records. That is a separate job; check one archived dry-cooking PDF from after 18 Nov first, to confirm.

---

## Order to run it in

1. You agree the four records (sections 1 to 4). Dry-cooking (section 5) is done.
2. Run `record-defs-sync-2026-12-03.sql` in the Supabase SQL editor. If any block reports "no longer version N", stop and tell Claude. Someone has changed that record since, and its SQL must be regenerated.
3. Claude exports to a temporary folder and confirms the four come out identical to the live files.
4. When this and the Phase 0 SQL (`rec-7.4.8-phase0-definitions.sql`) have both been run, a normal full export is safe again. It also records the new versions for the archive.
