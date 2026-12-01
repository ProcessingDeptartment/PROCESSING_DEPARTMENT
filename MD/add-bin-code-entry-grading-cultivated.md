# Bin Code — editable-with-derive + label fixes — Grading Production Logs

## Context & requirements

The `binCode` column in the **Collection Bins** roster is currently `readOnly: true` and auto-derived as `{sizeGrade}-{binNo}` (e.g. `14g-16g-1`). Four things are needed:

1. **Keep the sequential auto-generation** — the code should still be pre-filled from the derive logic so the operator doesn't have to type it from scratch every time.
2. **Make it editable** — occasionally the auto-sequence is wrong and the operator needs to correct it.
3. **Rename the roster row heading** from `"Bin"` to `"Bin Code"`.
4. **Update the confirm column** — currently labelled "Start weight checked" / confirm text "Checked on scale". Should confirm both the bin code and the start weight; rename to "Confirm code and weight".

Bin code traceability flow: bin code stays on the bin → when the bin fills a full box, that box takes the bin code → the bin increments to the next code in sequence.

Apply to **both** `grading-production-log-cultivated` and `grading-production-log-ranched` (identical roster structure).

---

## Required changes

### A. Record definition JSON (both files)

**File:** `public/data/record-defs/grading-production-log-cultivated.json`
**File:** `public/data/record-defs/grading-production-log-ranched.json`

#### 1. Rename row heading — `roster.rowTitle`

```json
// Before
"rowTitle": "Bin"

// After
"rowTitle": "Bin Code"
```

#### 2. Make binCode editable-with-derive — `roster.columns`

Find the `binCode` column entry:

```json
{
  "key": "binCode",
  "label": "Bin code",
  "type": "text",
  "readOnly": true,
  "layoutRow": 1,
  "deriveJoin": { "sep": "-", "parts": ["sizeGrade", "binNo"] }
}
```

Replace with:

```json
{
  "key": "binCode",
  "label": "Bin code",
  "type": "text",
  "required": true,
  "layoutRow": 1,
  "deriveJoin": { "sep": "-", "parts": ["sizeGrade", "binNo"] },
  "deriveEditable": true
}
```

#### 3. Update the confirm column — `roster.columns`

Find the `startConfirmed` column entry:

```json
{
  "key": "startConfirmed",
  "label": "Start weight checked",
  "type": "confirm",
  "required": true,
  "confirms": "binWeightStart",
  "layoutRow": 1,
  "confirmText": "Checked on scale"
}
```

Replace with:

```json
{
  "key": "startConfirmed",
  "label": "Confirm code and weight",
  "type": "confirm",
  "required": true,
  "confirms": ["binCode", "binWeightStart"],
  "layoutRow": 1,
  "confirmText": "Code and start weight confirmed"
}
```

**What changes:**
- `label` → `"Confirm code and weight"` (was `"Start weight checked"`)
- `confirms` → array `["binCode", "binWeightStart"]` (was single string `"binWeightStart"`) — the confirmation now covers both fields
- `confirmText` → `"Code and start weight confirmed"` (was `"Checked on scale"`)

If the engine does not yet support `confirms` as an array, it will need a small update in `form-record.js` — see section B below.

---

### B. form-record.js changes

**File:** `public/lib/form-record.js`

Two engine updates needed:

#### 1. Support `deriveEditable`

Currently, when `deriveJoin` is present the engine writes the derived value and locks the field read-only. Add a branch for `deriveEditable: true`:

- **On row creation:** compute and write the derived value exactly as today
- **On subsequent renders / data loads:** do NOT overwrite a value the operator has already entered — only fill if the field is currently empty
- **UI:** render as a normal editable text input

```js
// Pseudocode — adapt to the engine's actual structure
if (col.deriveJoin) {
  const derived = col.deriveJoin.parts.map(p => rowData[p] ?? '').join(col.deriveJoin.sep);
  if (col.deriveEditable) {
    if (!rowData[col.key]) rowData[col.key] = derived; // pre-fill only if empty
    // render as normal editable input
  } else {
    rowData[col.key] = derived;
    col._readOnly = true; // existing behaviour
  }
}
```

#### 2. Support `confirms` as an array

If `confirms` is currently expected to be a string, update the confirm-column logic to also handle an array:

```js
// Pseudocode
const confirmsFields = Array.isArray(col.confirms) ? col.confirms : [col.confirms];
// Gate: confirm button is enabled only when ALL confirmsFields have a value
const canConfirm = confirmsFields.every(f => !!rowData[f]);
```

After changing `form-record.js`, bump the `?v=N` query param in every HTML file that references it:

```bash
grep -rl "form-record.js" public/records/
# Increment ?v=N in each file found
```

---

## DB sync

Update `RosterColumnDef` rows for both record keys:

**`binCode` row:**

| Column | Old | New |
|--------|-----|-----|
| `readOnly` | `true` | `false` / null |
| `required` | — | `true` |
| `extraJson.deriveEditable` | — | `true` |

**`startConfirmed` row:**

| Column | Old | New |
|--------|-----|-----|
| `label` | `"Start weight checked"` | `"Confirm code and weight"` |
| `extraJson.confirms` | `"binWeightStart"` | `["binCode","binWeightStart"]` |
| `extraJson.confirmText` | `"Checked on scale"` | `"Code and start weight confirmed"` |

**`RecordDefinition` / roster config — `rowTitle`:**

| Field | Old | New |
|-------|-----|-----|
| `rowTitle` | `"Bin"` | `"Bin Code"` |

After all DB updates:

```bash
node scripts/export-record-defs.mjs
```

---

## Deployment

```bash
git add public/data/record-defs/grading-production-log-cultivated.json \
        public/data/record-defs/grading-production-log-ranched.json \
        public/lib/form-record.js \
        public/records/
git commit -m "feat: bin code editable-with-derive, row heading and confirm column renamed on grading logs"
```

Push → Render auto-deploys (~30s).
