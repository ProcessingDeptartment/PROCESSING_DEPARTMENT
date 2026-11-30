# Task: Salting (OOSW) — Remove size range, allow archive without it

## Context

File: `public/data/record-defs/salting-oosw.json`

From today (2026-11-26) forward, the OOSW salting record no longer captures size range. Old records have `sizeRange` filled; new ones will not. Two changes are needed:

---

## 1. Edit `public/data/record-defs/salting-oosw.json`

Remove these two columns from `roster.columns`:

```json
{"key":"sizeRange","label":"Size range","type":"select","options":["0-50g","50-100g","100-150g","150-200g","200-250g","250-300g","300-350g","350-400g","400-450g","450g+"]},
{"key":"wholeWeight","label":"Size-range whole weight (kg)","type":"derived","readOnly":true,"deriveGroupSum":{"sum":"wholeWeight","source":"abalone-receiving","groupBy":"sizeRange"}},
```

Remaining roster columns should be just:
```json
{"key":"totalOoswKg","label":"Total OOSW (kg)","type":"computed","unit":"kg","readOnly":true,"sumRosterColumn":"weight"},
{"key":"weight","label":"OOSW weight (kg)","type":"number"}
```

Also remove the `restrict` block from `autofill[0]` — delete:
```json
,"restrict":{"sizeRange":"sizeRange"}
```

---

## 2. Fix archiving validation in `public/lib/form-record.js`

The archiving logic validates roster rows and likely flags missing `sizeRange` as an error. Since records from today forward won't have it, the validation must allow an empty/blank `sizeRange`.

Find the section of `form-record.js` that validates roster columns before archiving (search for `sizeRange` or for archive/validation logic on roster columns). Add a guard so that `sizeRange` is treated as optional — i.e., a missing or empty `sizeRange` value is **not** an archiving error.

If the validation is column-driven (checks all roster columns for a value), the fix is to skip validation for columns whose `type` is `select` and value is falsy — **or** more precisely, check for the specific key `sizeRange` and skip it.

Pattern to look for and fix:
- Any `required` check on roster column values during archive
- Any completeness check that counts filled roster fields and fails if `sizeRange` is blank

The goal: a record with no `sizeRange` data in any roster row must archive without error.

---

## 3. After editing the JSON

Commit and push `public/data/record-defs/salting-oosw.json` and `public/lib/form-record.js` (with version bump per CLAUDE.md if form-record.js changed).

No DB change needed — the JSON file is the source the browser reads.
