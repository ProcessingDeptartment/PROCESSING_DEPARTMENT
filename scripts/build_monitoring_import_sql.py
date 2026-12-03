#!/usr/bin/env python3
"""
Build the SQL that loads the 2026 workbook readings into the live monitoring records:

  LHA Water Monitoring (REC 7.8.9.1)        formrecord:lha-water-monitoring
  Chiller Temperature Monitoring (REC 7.9.1) monitoring_log:chiller-temperature-monitoring
  Water Monitoring (REC 7.8.9)               monitoring_log:water-monitoring

Source: 'Temperature, pH & Humidity Monitoring Trending 2025.xlsx' (same file and parser as
extract_quality_trends.py). Decisions agreed with the user on 2026-12-03:
  - 2026 readings only, up to the day before the app records started (2026-12-01).
  - Suspect readings are left out (LHA or chiller above 25 C, pH below 2 or above 12).
  - Each entry is marked as verified on the paper record; no person's name is put on it.
  - Chiller 2026 cell B6 reads 08.10.2026 between 07.01 and 09.01: filed under 2026-01-08.

The SQL is for the user to run in the Supabase SQL editor. It is idempotent: entry ids are
fixed (import_<record>_<yyyymmdd>) and an id already in the record is skipped. New entries go
in front of the existing ones, so each record stays in date order. A KeyValueHistory row and
one SubmissionHistory 'add' row per entry are written, as a normal save would.

  python scripts/build_monitoring_import_sql.py      # writes monitoring-history-2026-import.sql
"""

import json
import os
import sys
from datetime import date, datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import extract_quality_trends as xq  # noqa: E402

ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'monitoring-history-2026-import.sql')

FROM = date(2026, 1, 1)
BEFORE = date(2026, 12, 1)          # first app entry; workbook readings from here on are not loaded
SUSPECT_TEMP = 25.0
PH_OK = (2.0, 12.0)
ACTOR, ROLE = 'Workbook import', 'SYSTEM'
IMPORTED_AT = int(datetime.now(timezone.utc).timestamp() * 1000)


class PatchedSheet:
    """A worksheet with single cells overridden (row and column are 1-based)."""

    def __init__(self, ws, fixes):
        self.rows = [list(r) for r in ws.iter_rows(values_only=True)]
        for (r, c), (expect, value) in fixes.items():
            got = self.rows[r - 1][c - 1] if r - 1 < len(self.rows) else None
            if xq.norm(got) == expect:
                self.rows[r - 1][c - 1] = value
            else:
                print('  note: cell %s%d is %r, not %r; left as is' % (chr(64 + c), r, got, expect))

    def iter_rows(self, values_only=True):
        return iter(tuple(r) for r in self.rows)


def num_text(v):
    """Readings are stored as strings, as the app stores them."""
    return ('%.4f' % round(v, 4)).rstrip('0').rstrip('.')


def ts(d):
    """08:00 South African time on that day, in ms."""
    return int(datetime(d.year, d.month, d.day, 6, 0, tzinfo=timezone.utc).timestamp() * 1000)


def base_entry(rec, d, sheet, values):
    ds = d.isoformat()
    return {
        'id': 'import_%s_%s' % (rec, ds.replace('-', '')),
        'values': values,
        'status': 'submitted',
        'source': 'workbook-import',
        'submittedAt': ts(d),
        'createdAt': IMPORTED_AT,
        'updatedAt': IMPORTED_AT,
        'history': [],
        'completedBy': {'by': 'Paper record', 'title': 'Workbook import', 'date': ds, 'signature': 'Paper record'},
        'verification': {'verifiedBy': 'Verified on paper record', 'verifiedSig': 'Paper record',
                         'verifiedDate': ds, 'verifiedSignature': 'Paper record', 'loggedAt': IMPORTED_AT},
        'importedFrom': {'file': xq.F_TEMP, 'sheet': sheet},
    }


def in_window(p):
    d = date.fromisoformat(p['d'])
    return d if FROM <= d < BEFORE else None


def build(wb):
    skipped = {'lha': 0, 'chiller': 0, 'water': 0}
    out = {}

    sheet = 'Wet Storage (LHA)'
    lha = []
    for p in xq.parse_blocks(wb[sheet], {'Temp': 'temp'}):
        d = in_window(p)
        v = p['v'].get('temp')
        if not d or v is None:
            continue
        if v > SUSPECT_TEMP:
            skipped['lha'] += 1
            continue
        lha.append(base_entry('lha', d, sheet, {'temperature': num_text(v), 'chillerOperating': '', 'comments': ''}))
    out['formrecord:lha-water-monitoring'] = ('lha-water-monitoring', lha)

    sheet = 'Chiller Monitoring 2026'
    ws = PatchedSheet(wb[sheet], {(6, 2): ('08.10.2026', '08.01.2026')})
    ch = []
    for p in xq.parse_blocks(ws, {'Chiller 1 Temp': 'c1', 'Chiller 2 Temp': 'c2'}):
        d = in_window(p)
        if not d:
            continue
        readings = []
        for k, unit in (('c1', 'Chiller 1'), ('c2', 'Chiller 2')):
            v = p['v'].get(k)
            if v is None:
                continue
            if v > SUSPECT_TEMP:
                skipped['chiller'] += 1
                continue
            readings.append({'chillerUnit': unit, 'dialTemp': num_text(v), 'productTemp': '', 'correctiveAction': ''})
        if not readings:
            continue
        e = base_entry('chiller', d, sheet, {'productCovered': '', 'readings': readings})
        e['inSpec'] = all(0 <= float(r['dialTemp']) <= 10 for r in readings)
        ch.append(e)
    out['monitoring_log:chiller-temperature-monitoring'] = ('chiller-temperature-monitoring', ch)

    sheet = 'Water pH Monitoring 2026'
    wa = []
    labels = {'pH: Fresh water': 'fresh', 'pH: Salt water': 'salt', 'Salt %': 'saltPct'}
    for p in xq.parse_blocks(wb[sheet], labels):
        d = in_window(p)
        if not d:
            continue
        vals = {'freshWaterPh': '', 'seaWaterSalt': '', 'seaWaterPh': '', 'comments': ''}
        for k, field, is_ph in (('fresh', 'freshWaterPh', True), ('salt', 'seaWaterPh', True), ('saltPct', 'seaWaterSalt', False)):
            v = p['v'].get(k)
            if v is None:
                continue
            if is_ph and not (PH_OK[0] <= v <= PH_OK[1]):
                skipped['water'] += 1
                continue
            vals[field] = num_text(v)
        if not any(vals[f] for f in ('freshWaterPh', 'seaWaterSalt', 'seaWaterPh')):
            continue
        e = base_entry('water', d, sheet, vals)
        e['inSpec'] = None
        wa.append(e)
    out['monitoring_log:water-monitoring'] = ('water-monitoring', wa)
    return out, skipped


def sql_for(key, record_key, entries):
    body = json.dumps(entries, separators=(',', ':'), ensure_ascii=False)
    assert '$imp$' not in body
    q = key.replace("'", "''")
    r = record_key.replace("'", "''")
    return f"""
-- {key}: {len(entries)} entries, {entries[0]['id'][-8:]} to {entries[-1]['id'][-8:]}
WITH imp AS (
  SELECT e, ord FROM jsonb_array_elements($imp${body}$imp$::jsonb) WITH ORDINALITY AS t(e, ord)
),
cur AS (
  SELECT key, value FROM "KeyValue" WHERE key = '{q}' FOR UPDATE
),
add AS (
  SELECT i.e, i.ord FROM imp i, cur
  WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(cur.value::jsonb) c WHERE c->>'id' = i.e->>'id')
),
addtxt AS (
  SELECT string_agg(e::text, ',' ORDER BY ord) AS txt, count(*) AS n FROM add
),
upd AS (
  UPDATE "KeyValue" kv
     SET value = '[' || a.txt || CASE WHEN btrim(cur.value) = '[]' THEN ']' ELSE ',' || substr(ltrim(cur.value), 2) END,
         "updatedAt" = now()
    FROM cur, addtxt a
   WHERE kv.key = cur.key AND a.n > 0
  RETURNING kv.key, cur.value AS before, kv.value AS after
),
kvh AS (
  INSERT INTO "KeyValueHistory" (key, action, before, after, actor, role)
  SELECT key, 'set', before, after, '{ACTOR}', '{ROLE}' FROM upd
  RETURNING key
)
INSERT INTO "SubmissionHistory" (key, "recordKey", "entryId", action, event, before, after, actor, role)
SELECT '{q}', '{r}', a.e->>'id', 'add', 'set', NULL, a.e::text, '{ACTOR}', '{ROLE}'
  FROM add a WHERE EXISTS (SELECT 1 FROM upd);
"""


def main():
    path = os.path.join(xq.SRC, xq.F_TEMP)
    print('Reading %s' % path)
    import openpyxl
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    out, skipped = build(wb)
    wb.close()

    parts = [
        '-- Load 2026 workbook readings into the live monitoring records.',
        '-- Generated %s by scripts/build_monitoring_import_sql.py from %s.' % (
            datetime.now().isoformat(timespec='seconds'), xq.F_TEMP),
        '-- Run once in the Supabase SQL editor. Safe to run again: entries already present are skipped.',
        '-- Suspect readings left out: %s.' % ', '.join('%s %d' % kv for kv in skipped.items()),
        '',
        'BEGIN;',
    ]
    for key, (rk, entries) in out.items():
        print('  %-48s %4d entries  %s .. %s' % (key, len(entries), entries[0]['id'][-8:], entries[-1]['id'][-8:]))
        parts.append(sql_for(key, rk, entries))
    parts += [
        '-- Check: imported entries per record (expect %s)' % ', '.join(str(len(e)) for _, e in out.values()),
        """SELECT key, count(*) FILTER (WHERE e->>'source' = 'workbook-import') AS imported, count(*) AS total
  FROM "KeyValue", jsonb_array_elements(value::jsonb) e
 WHERE key IN (%s)
 GROUP BY key;""" % ', '.join("'%s'" % k for k in out),
        '',
        'COMMIT;',
        '',
    ]
    print('  suspect readings left out: %s' % skipped)
    with open(OUT, 'w', encoding='utf-8', newline='\n') as fh:
        fh.write('\n'.join(parts))
    print('Wrote %s (%.0f KB)' % (OUT, os.path.getsize(OUT) / 1024.0))


if __name__ == '__main__':
    main()
