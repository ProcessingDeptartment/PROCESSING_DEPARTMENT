# Quality Trends: full monitoring trends (LHA, chiller, freezer, water)

Instruction file for Claude Code. Written 2026-12-03.

## Goal

`public/pages/quality-trends.html` has a tab called **Temperature (LHA)** that shows only LHA temperature, hard-coded, ending Apr 2026. Replace it with a **Monitoring Trends** tab covering the three monitoring records that are now live, with workbook history and live app entries on the same charts.

| Record | Doc | Storage key (live) | Entry values |
|---|---|---|---|
| LHA Water Monitoring | REC 7.8.9.1 | `formrecord:lha-water-monitoring` | `temperature`, `chillerOperating` (Y/N), `comments` |
| Chiller Temperature Monitoring | REC 7.9.1 | `monitoring_log:chiller-temperature-monitoring` | `readings[]`: `chillerUnit`, `dialTemp`, `productTemp`, `correctiveAction`; plus `productCovered` |
| Water Monitoring | REC 7.8.9 | `monitoring_log:water-monitoring` | `freshWaterPh`, `seaWaterSalt`, `seaWaterPh`, `comments` |

Each stored value is a JSON string holding an array of entries: `{ id, values, status, submittedAt (ms), ... }`. Readings are **strings**. `chillerUnit` is `"Chiller 1"`, `"Chiller 2"` or `"Freezer"`. On 2026-12-03 there were 4 chiller, 2 water and 5 LHA entries, starting 2026-12-01.

Out of scope: dry room and grading room temperature/humidity, and the other tabs on the page.

## Current state (checked 2026-12-03)

- `quality-trends.html` loads Chart.js 4.4.1 and `/lib/page-nav.js`. It does no data fetching: `tempData`, the four stat cards and the table are typed into the HTML.
- `public/data/quality-trends.json` already has `trends[]` for `lha-temp`, `chiller-2025`, `chiller-2026`, `water-ph-2025/2026`, `water-salinity-2025/2026` (shape: `points: [{ d, v: {key: number} }]`, optional `spec`). The page does not read it, and it is stale.
- It is built by `scripts/extract_quality_trends.py`.

## Step 1: fix the extractor

**Bug:** `parse_blocks()` reads column positions from the first header row only. In `Wet Storage (LHA)`, later month blocks sit in different columns (header rows around 108, 136 and 137), so months are lost.

**Fix:** re-read block positions at every row containing a `Date` header cell. A new header replaces only the block it overlaps (start column within 2); other active blocks stay, because rows 136 and 137 each declare different blocks and row 137 also holds data for the left-hand ones. Do not treat a header row as data-free.

**Source workbook:** the script reads `../Online system/19. Quality report/Temperature, pH & Humidity Monitoring Trending 2025.xlsx`. The user supplied a newer copy on 2026-12-03 (`Temperature_pH__Humidity_Monitoring_Trending_2025.xlsx`). Before running, confirm the file at that path has LHA readings up to 2026-11-20; if not, ask the user to put the new copy there. Do not run the script if any of its other source workbooks are missing, since their sections would drop out of the JSON.

**Expected point counts after the fix** (from the supplied copy):

| Sheet | Points | Range |
|---|---|---|
| Wet Storage (LHA) | 466 (current parser gives 307) | 2025-01-02 to 2026-11-20 |
| Chiller Monitoring 2025 | 245 | 2025-01-03 to 2025-12-31 |
| Chiller Monitoring 2026 | 238 | 2026-01-05 to 2026-11-23 |
| Water pH Monitoring 2025 | 235 | 2025-01-02 to 2025-12-31 |
| Water pH Monitoring 2026 | 233 | 2026-01-05 to 2026-11-23 |

## Step 2: load data in the page

1. Add `/lib/data-store.js?v=5` and `/lib/api-backend.js?v=19` (use whatever versions are current) before the page script.
2. Fetch `/data/quality-trends.json` (`cache: 'no-cache'`) for history.
3. Fetch each live key with `window.FacilityApi.fetch('/api/storage/key/' + encodeURIComponent(key))`; parse `body.value`. A null value means no entries.
4. Map each entry with `status === 'submitted'` to a point dated from `submittedAt`, in Africa/Johannesburg time. Convert strings to numbers; blank or non-numeric becomes `null`, never 0.
5. Merge into one date-sorted series per measure. Keep every live reading (several per day). If a date has both workbook and live data, use live only.
6. Draw history first. If the API is asleep or unauthorised, keep the history charts and show a small "live entries unavailable" note.

## Step 3: tab layout

Rename the tab to **Monitoring Trends**. Keep the panel id `temp` and the existing hash routes working.

Controls at the top: date range (30 days, 90 days, 12 months, All; default 90 days) and view (Daily readings, Monthly average).

| Chart | Series | Limits |
|---|---|---|
| LHA water temperature | temperature (history `temp` + live) | 12 to 18 °C |
| Chiller dial temperature | Chiller 1, Chiller 2 (history `c1`, `c2` + live `dialTemp`) | 0 to 10 °C |
| Chiller product temperature | Chiller 1, Chiller 2 (live `productTemp` only) | 0 to 10 °C |
| Freezer temperature | dial and product (live only) | -35 to 0 °C on dial |
| Water pH | fresh, sea (history `fresh`, `salt` + live `freshWaterPh`, `seaWaterPh`) | none set |
| Sea water salt % | history `saltPct` + live `seaWaterSalt` | none set |

- History series key `salt` is **sea water pH**; `saltPct` is salinity.
- Read limits from `/data/record-defs/<recordKey>.json` (`sections[].fields[].spec`, `repeatingRows.rowFields[].spec`, `specFields[].spec`, `ncThresholds`) so threshold changes follow through. The table above shows today's values. Draw no limit line where min and max are null.
- Limits are dashed lines; out-of-limit points are red. Gaps stay gaps (`spanGaps: false` across breaks longer than 7 days).
- Stat cards per chart group: latest reading with date, average for the selected range, count out of limits. Compute them; remove the hard-coded cards.
- Replace the old table with a monthly table (month, count, average, min, max, out of limits, suspect) with a selector for the measure.
- With very few live points, still plot them. An empty series shows "No entries yet".
- Header badge: show the latest data date in place of the fixed "Updated Oct 2026".

## Step 4: suspect readings

The workbook has typing errors and implausible values. Do not delete or correct them. Apply these display rules, kept in one constant so the user can change them:

| Measure | Suspect if |
|---|---|
| LHA water temperature | above 25 °C |
| Chiller dial or product temperature | above 25 °C (history only) |
| pH | below 2 or above 12 |

Suspect **history** points are left off the lines, averages and axis scaling, and counted in the table and in a note under the chart, with a "show suspect readings" toggle. Never hide live app entries: plot them and flag them.

Known cases to report back to the user:

- LHA has many readings above 25 °C in Sep 2025 to Jan 2026, Mar 2026 and Jun to Aug 2026 (for example 20 of 25 in Jul 2026). The current page says these look like humidity values; that cause is not confirmed.
- Chiller history has readings up to about 76 °C, mostly Oct 2025 to Jan 2026.
- `Water pH Monitoring 2026` has a sea water pH of 38.51 in Aug 2026.
- `Chiller Monitoring 2026` cell B6 reads `08.10.2026` between 07.01 and 09.01; it is probably 08.01.2026.
- LHA Sep 2026 averages about 11.7 °C, below the 12 °C minimum. This is plausible data, so show it as out of limits.

Remove the old "Data issue detected" note and generate the note from these counts.

## Files to touch

| File | Change |
|---|---|
| `scripts/extract_quality_trends.py` | Header-row fix in `parse_blocks()` |
| `public/data/quality-trends.json` | Regenerate |
| `public/pages/quality-trends.html` | New tab content, data loading, remove hard-coded temperature data |

`MD/chiller-monitoring-trend-graphs.md` asks for graphs on the REC 7.9.1 record page itself. That is a separate task; do not do it here. Its freezer limits (-28 to 2 °C) differ from the current record definition (-35 to 0 °C), so use the record definition.

## Acceptance checks

- [ ] Extractor output matches the point counts above; Sep and Oct 2026 LHA data are present.
- [ ] Other sections of `quality-trends.json` are still present.
- [ ] All six charts render on desktop and tablet widths, and resize correctly after switching tabs.
- [ ] Live entries from 2026-12-01 onward appear, matching the record pages.
- [ ] With the API blocked, history still renders and the note shows.
- [ ] Blank freezer `productTemp` plots as a gap.
- [ ] Other tabs and `#chiller-2025`, `#temp` links still work.
- [ ] No console errors.

Commit and push to `main` only after the user has reviewed locally (`npm run dev`).
