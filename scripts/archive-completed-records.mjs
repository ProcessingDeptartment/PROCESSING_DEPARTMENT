// Pull every submitted record from the database into the PROCESSING ARCHIVE on the T drive (MD/10_Archive-System.md).
// The API archives on verify, but it runs on Render and cannot reach the T drive -- so this script, run from a
// machine on the office network, is what actually fills the archive with records.
//
// It archives ALL submissions (drafts excluded), verified or not: one page per record + job + submission day, at
// completed-records/<recordKey>/<YYYY-MM>/<jobNo>_<YYYY-MM-DD>.html (JSON copy under json/...). Each entry shows
// whether it is submitted or verified. Safe to re-run (and to schedule): a group already archived with the same
// content is skipped; a group that has changed (new entry, edit, now verified) is rewritten.
// Read-only against the database. Needs DATABASE_URL.
//
//   node scripts/archive-completed-records.mjs [--since YYYY-MM-DD] [--record <recordKey>] [--verified-only]
//                                              [--archive-out "<path>"] [--dry-run]

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createRequire } from 'module';
import { PrismaClient } from '@prisma/client';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  if (i === -1) return null;
  if (!args[i + 1] || args[i + 1].startsWith('--')) { console.error(name + ' needs a value'); process.exit(1); }
  return args[i + 1];
};
const since = opt('--since');
const onlyRecord = opt('--record');
const dryRun = args.includes('--dry-run');
const verifiedOnly = args.includes('--verified-only');
const forceRegen = args.includes('--force');
if (since && !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(since)) { console.error('--since must be YYYY-MM-DD'); process.exit(1); }
if (opt('--archive-out')) process.env.ARCHIVE_OUT = opt('--archive-out');   // before archive-writer resolves the root

const require = createRequire(import.meta.url);
const { archiveRoot, readIndex, safeSegment, beginBatch, endBatch, writeCsv, fieldLabels } = require('./archive-writer.js');
const { archiveSubmissions, jobNoOf, loadRecordConfig, configForDay } = require('../src/archive-completed-record.js');

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const subTable = (recordKey) => 'sub_' + recordKey.replace(/-/g, '_');
// Facility time (SAST, UTC+2, no daylight saving), so a late-evening entry is filed under the right day.
const dayOf = (v) => {
  if (v == null || v === '') return null;
  const d = v instanceof Date ? v : new Date(typeof v === 'string' && /^[0-9]+$/.test(v) ? Number(v) : v);
  return isNaN(d) ? null : new Date(d.getTime() + 2 * 3600 * 1000).toISOString().slice(0, 10);
};

const prisma = new PrismaClient();
const root = archiveRoot();
console.log('archive: ' + root + (dryRun ? '  (dry run -- nothing will be written)' : ''));

const defs = await prisma.recordDefinition.findMany({ where: onlyRecord ? { recordKey: onlyRecord } : {}, select: { recordKey: true }, orderBy: { recordKey: 'asc' } });

let allRevisions = [];
try {
  allRevisions = await prisma.recordDefinitionRevision.findMany({
    orderBy: [{ recordKey: 'asc' }, { snapshotAt: 'asc' }],
    select: { recordKey: true, version: true, snapshotAt: true },
  });
} catch { /* table not yet migrated — versioned snapshots unavailable, falls back to current config */ }
const revisionsByKey = new Map();
for (const r of allRevisions) {
  if (!revisionsByKey.has(r.recordKey)) revisionsByKey.set(r.recordKey, []);
  revisionsByKey.get(r.recordKey).push(r);
}

// Document revision in force on a day: the highest revision logged by the end of that day (SAST), else the
// template's docRevisionStart. The same rule archive-record-def-history.mjs files templates under.
const { loadRevisionLogs, revisionAt } = require('./revision-log.js');
const revLog = loadRevisionLogs(await prisma.keyValue.findMany({ where: { key: { startsWith: 'document_revision:' } }, select: { key: true, value: true } }));
const revisionOn = (recordKey, day, cfg) => revisionAt(revLog, recordKey, Date.parse(day + 'T23:59:59.999+02:00'), (cfg || {}).docRevisionStart);

// submission id -> the verification that covers it (entries verified before `verification` was stamped on them).
const events = await prisma.verificationEvent.findMany({
  where: onlyRecord ? { recordKey: onlyRecord } : {},
  include: { entries: { select: { submissionId: true } } },
  orderBy: [{ recordKey: 'asc' }, { position: 'asc' }],
});
const verifiedBy = new Map();
for (const ev of events) {
  const verification = {
    verifiedBy: ev.verifiedBy, verifiedSig: ev.verifiedTitle,
    verifiedDate: ev.verifiedDate ? ev.verifiedDate.toISOString().slice(0, 10) : null,
    verifiedSignature: ev.verifiedSignature, loggedAt: ev.loggedAt ? ev.loggedAt.getTime() : null,
  };
  for (const { submissionId } of ev.entries) {
    const k = ev.recordKey + '|' + submissionId;
    if (!verifiedBy.has(k)) verifiedBy.set(k, verification);
  }
}

const already = new Map();   // "<recordKey>|<label>" -> content hash + revision of what is archived
for (const e of readIndex(root)) if (e.type === 'completed-record') already.set(e.key + '|' + e.label, (e.sha256 || '') + '|' + e.revision);

let archived = 0, unchanged = 0, failed = 0, entriesTotal = 0, csvWritten = 0;

// ---- one-file CSV ----------------------------------------------------------------------------------------------------
// A list of row objects, or that list saved as JSON text.
const rowList = (x) => {
  if (typeof x === 'string' && /^\s*\[/.test(x)) { try { x = JSON.parse(x); } catch { return null; } }
  return Array.isArray(x) && x.length && x.every((r) => r && typeof r === 'object' && !Array.isArray(r)) ? x : null;
};
// One cell = one value: a list of plain values (multi-select) is joined with "; ".
const cellOf = (v) => (Array.isArray(v) && v.every((x) => x == null || typeof x !== 'object') ? v.filter((x) => x != null && x !== '').join('; ') : v);
const natural = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });

function writeRecordCsv(recordKey, all) {
  const cfg = loadRecordConfig(recordKey) || {};
  const labels = fieldLabels(cfg);
  const order = Object.keys(labels);
  const rank = (k) => (order.indexOf(k) === -1 ? order.length : order.indexOf(k));
  const byForm = (a, b) => rank(a) - rank(b);
  const rosterCfgs = [...(cfg.roster ? [cfg.roster] : []), ...(Array.isArray(cfg.rosters) ? cfg.rosters : [])];
  const keyOf = (c) => (c && typeof c === 'object' ? c.key : c);

  // How the rows of one list are told apart: a name per row -> columns; no name -> one line per row.
  const specFor = (source) => {
    if (source.kind === 'value') {
      const rr = cfg.repeatingRows || {};
      const u = keyOf(rr.uniqueKey);
      const opts = ((rr.rowFields || []).find((f) => f.key === u) || {}).options || [];
      return { title: rr.rowLabel || labels[source.key] || source.key, nameKey: u, opts, named: !!(u && opts.length), rowTitle: rr.rowLabel || 'Row' };
    }
    const rc = (source.key ? rosterCfgs.find((r) => r.key === source.key) : null) || rosterCfgs[source.index] || rosterCfgs[0] || {};
    const named = !!(rc.fixedRows || rc.fixedGroups);   // a fixed set of rows; anything else is an open-ended list
    const nameKey = rc.fixedGroups ? keyOf(rc.binIdColumn) || null : null;
    return { title: rc.title || 'Rows', nameKey, opts: [], named, rowTitle: rc.rowTitle || 'Row', withTitle: false };
  };
  // Every list in an entry: the record forms' roster(s), and any field whose value is a list of rows (monitoring logs).
  const listsOf = (entry) => {
    const out = [];
    if (Array.isArray(entry.roster)) out.push({ kind: 'roster', key: null, index: 0, list: entry.roster });
    else if (entry.rosters && typeof entry.rosters === 'object') Object.entries(entry.rosters).forEach(([k, l], i) => { if (Array.isArray(l)) out.push({ kind: 'roster', key: k, index: i, list: l }); });
    for (const [k, x] of Object.entries(entry.values || {})) { const l = rowList(x); if (l) out.push({ kind: 'value', key: k, list: l }); }
    return out;
  };
  const sourceId = (s) => s.kind + ':' + (s.key || s.index);

  // First pass: which plain fields, which named groups (and their fields), which list fields.
  const plainKeys = [], listValueKeys = new Set();
  const groups = new Map();      // "<sourceId>|<name>" -> { name, src, keys:Set, firstSeen }
  let lineSource = null;         // the one open-ended list that becomes lines
  let lineTitle = '';
  const lineKeys = [];
  const named = (spec, r, i) => {
    if (spec.nameKey && r[spec.nameKey] != null && String(r[spec.nameKey]).trim() !== '') return (spec.withTitle ? spec.rowTitle + ' ' : '') + String(r[spec.nameKey]).trim();
    return spec.rowTitle + ' ' + (i + 1);
  };
  const namesIn = (spec, list) => {   // same name twice in one entry -> "Chiller 1 (2)"
    const seen = {};
    return list.map((r, i) => { const n = named(spec, r || {}, i); seen[n] = (seen[n] || 0) + 1; return seen[n] > 1 ? n + ' (' + seen[n] + ')' : n; });
  };
  let seq = 0;
  for (const { entry } of all) {
    for (const [k, x] of Object.entries(entry.values || {})) { if (rowList(x)) listValueKeys.add(k); else if (!plainKeys.includes(k)) plainKeys.push(k); }
    for (const src of listsOf(entry)) {
      const spec = specFor(src);
      if (!spec.named && (!lineSource || lineSource === sourceId(src))) {
        lineSource = sourceId(src);
        lineTitle = String(spec.title || 'Line').split(/\s+[—(-]\s*/)[0].trim();   // "Staff members — one row per..." -> "Staff members"
        for (const r of src.list) for (const k of Object.keys(r || {})) if (!lineKeys.includes(k)) lineKeys.push(k);
        continue;
      }
      const names = spec.named ? namesIn(spec, src.list) : src.list.map((_, i) => 'Row ' + (i + 1));
      src.list.forEach((r, i) => {
        const gk = sourceId(src) + '|' + names[i];
        if (!groups.has(gk)) groups.set(gk, { name: names[i], src: sourceId(src), spec, keys: new Set(), first: seq++ });
        for (const k of Object.keys(r || {})) if (k !== spec.nameKey) groups.get(gk).keys.add(k);
      });
    }
  }
  const plain = plainKeys.filter((k) => !listValueKeys.has(k)).sort(byForm);
  lineKeys.sort(byForm);
  // Group order: the form's own list of names (Chiller 1, Chiller 2, Freezer), else natural order (Steam 2 before 10).
  const groupList = [...groups.values()].sort((a, b) => {
    if (a.src !== b.src) return a.first - b.first;
    const ia = a.spec.opts.indexOf(a.name), ib = b.spec.opts.indexOf(b.name);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 1e9 : ia) - (ib === -1 ? 1e9 : ib);
    return natural(a.name, b.name);
  });
  const groupCols = groupList.flatMap((g) => [...g.keys].sort(byForm).map((k) => ({ g, k })));

  // Headers: the field's label; the key is added only where two columns would otherwise read the same.
  // Job number comes from the form's own field when it has one (one column, not two).
  const ownJob = plain.indexOf('jobNo');
  if (ownJob > 0) plain.unshift(plain.splice(ownJob, 1)[0]);
  const base = ['Submission id', 'Date', 'Time', ...(ownJob === -1 ? ['Job number'] : []), 'Status', 'Completed by', 'Verified by', 'Verified date'];
  const lab = (k) => labels[k] || k;
  // [text, key]: the key is added to a header only where two columns would otherwise read the same.
  const cols = [
    ...base.map((h) => [h, null]),
    ...plain.map((k) => [lab(k), k]),
    ...groupCols.map(({ g, k }) => [g.name + ' – ' + lab(k), k]),
    ...(lineSource ? [['Line no.', null], ...lineKeys.map((k) => [lab(k), k])] : []),
  ];
  // A line column named like an entry column (a job number on the entry and on each crate): "Crates – Job number".
  const entryNames = new Set(cols.slice(0, cols.length - (lineSource ? lineKeys.length : 0)).map(([h]) => h));
  if (lineSource) for (let i = cols.length - lineKeys.length; i < cols.length; i++) if (entryNames.has(cols[i][0])) cols[i][0] = lineTitle + ' – ' + cols[i][0];
  const count = {};
  for (const [h] of cols) count[h] = (count[h] || 0) + 1;
  const header = cols.map(([h, k]) => (count[h] > 1 && k ? h + ' [' + k + ']' : h));

  const body = [];
  for (const { entry, day, time, jobNo } of all) {
    const v = entry.values || {}, ver = entry.verification || {}, by = entry.completedBy || {};
    const cells = new Map();
    let lines = [];
    for (const src of listsOf(entry)) {
      const spec = specFor(src);
      if (sourceId(src) === lineSource) { lines = src.list; continue; }
      const names = spec.named ? namesIn(spec, src.list) : src.list.map((_, i) => 'Row ' + (i + 1));
      src.list.forEach((r, i) => { for (const [k, x] of Object.entries(r || {})) cells.set(sourceId(src) + '|' + names[i] + '|' + k, x); });
    }
    const head = [entry.id, day, time, ...(ownJob === -1 ? [jobNo || ''] : []), entry.status, typeof by === 'object' ? (by.by || '') : by, ver.verifiedBy || '', ver.verifiedDate || '',
      ...plain.map((k) => cellOf(v[k])), ...groupCols.map(({ g, k }) => cellOf(cells.get(g.src + '|' + g.name + '|' + k)))];
    if (!lineSource) { body.push(head); continue; }
    if (!lines.length) body.push([...head, '', ...lineKeys.map(() => '')]);
    lines.forEach((r, i) => body.push([...head, i + 1, ...lineKeys.map((k) => cellOf((r || {})[k]))]));
  }
  if (writeCsv(recordKey, header, body) === 'written') csvWritten++;
  // The old second file (<recordKey>_rows.csv) is replaced by the one file above.
  try { fs.unlinkSync(path.join(root, 'csv', safeSegment(recordKey + '_rows') + '.csv')); } catch {}
}

if (!dryRun) beginBatch();
try {
  for (const { recordKey } of defs) {
    if (!/^[a-z0-9][a-z0-9_.-]*$/.test(recordKey)) continue;
    let rows;
    try { rows = await prisma.$queryRawUnsafe(`SELECT * FROM "${subTable(recordKey)}"`); }
    catch { continue; }   // record has no submission table yet

    const groups = new Map();
    const all = [];
    for (const row of rows) {
      if (row.status === 'draft') continue;
      let parsed = {};
      try { parsed = JSON.parse(row.rawJson) || {}; } catch {}
      const verification = parsed.verification || verifiedBy.get(recordKey + '|' + row.id) || null;
      if (verifiedOnly && !verification) continue;
      const day = dayOf(row.submissionDate) || dayOf(row.submittedAt) || dayOf(parsed.submittedAt) || dayOf(row.createdAt) || dayOf(parsed.createdAt);
      if (!day || (since && day < since)) continue;
      const entry = { ...parsed, id: row.id, status: verification ? 'verified' : 'submitted', ...(verification ? { verification } : {}) };
      const jobNo = jobNoOf(entry, recordKey);
      // Job-based records: group ALL entries for a job together regardless of day (each steam is a
      // separate submission but they all belong to one job page). Monitoring logs (no jobNo) are
      // grouped by month.
      const gk = jobNo != null ? String(jobNo) : (day.slice(0, 7) + '|');   // monitoring: one page per month
      if (!groups.has(gk)) groups.set(gk, { day, jobNo, entries: [] });
      else { const g = groups.get(gk); if (day > g.day) g.day = day; }  // track latest day for subdir
      groups.get(gk).entries.push(entry);
      all.push({ entry, day, jobNo });
    }

    // csv/<recordKey>.csv: ONE file per record, nothing packed into one cell. One line per submission, with:
    //  - repeated readings from a FIXED set of names (the chiller log's Chiller 1 / Chiller 2 / Freezer, fixed rows or
    //    bin groups) spread into their own columns, e.g. "Chiller 1 – Dial temp", "Chiller 2 – Dial temp";
    //  - an open-ended list (pots, steams, baskets, crates, staff members, attendees...) one line per item instead,
    //    the submission's details repeated on each line, so the file never grows hundreds of columns wide.
    // Every column is kept, even one empty throughout (Job number on the logs), so the layout stays fixed. Only on a full
    // run, so a filtered run never leaves a partial file behind.
    if (!dryRun && !since && !verifiedOnly && all.length) {
      // Time of day the entry was submitted (SAST, HH:MM), so several entries on one day can be told apart. Blank for
      // imported entries: their stamp is made up (the workbook import puts 08:00 on every day), not a reading time.
      const timeOf = (e) => {
        if (/import/.test(String(e.source || ''))) return '';
        const v = e.submittedAt != null && e.submittedAt !== '' ? e.submittedAt : e.createdAt;
        if (v == null || v === '') return '';
        const d = new Date(typeof v === 'string' && /^[0-9]+$/.test(v) ? Number(v) : v);
        return isNaN(d) ? '' : new Date(d.getTime() + 2 * 3600 * 1000).toISOString().slice(11, 16);
      };
      for (const a of all) a.time = timeOf(a.entry);
      all.sort((a, b) => (a.day + a.time + a.entry.id).localeCompare(b.day + b.time + b.entry.id));
      writeRecordCsv(recordKey, all);
    }

    let n = 0;
    for (const g of groups.values()) {
      g.entries.sort((a, b) => String(a.id).localeCompare(String(b.id)));   // stable order -> stable hash
      entriesTotal += g.entries.length;
      const hash = sha(JSON.stringify(g.entries));
      // Records with no job number (monitoring logs) get one page per month, named YYYY-MM; it is re-archived (and
      // re-printed) as the month fills up. (Was 'log' for every group, so each one replaced the one before.)
      const name = g.jobNo ? String(g.jobNo) : g.day.slice(0, 7);
      const startDay = g.entries
        .map(e => dayOf(e.submissionDate) || dayOf(e.submittedAt) || dayOf(e.createdAt))
        .filter(Boolean)
        .sort()[0] || g.day;
      const revisions = revisionsByKey.get(recordKey) || [];
      const { revision, revisionDate } = revisionOn(recordKey, startDay, configForDay(recordKey, startDay, revisions));
      // Pages are filed under the job/entry name alone (archive-completed-record.js), so that is the index label.
      if (!forceRegen && already.get(recordKey + '|' + safeSegment(name)) === hash + '|' + revision) { unchanged++; continue; }
      if (dryRun) { archived++; n++; continue; }
      const entry = archiveSubmissions(recordKey, g.entries, {
        jobNo: g.jobNo, name, date: g.day, meta: { sha256: hash, revision, revisionDate, revisionDay: startDay },
        revisions, startDay, revision,
      });
      if (entry) { archived++; n++; } else { failed++; console.warn('FAILED ' + recordKey + ' ' + label); }
    }
    if (n) console.log((dryRun ? 'would archive ' : 'archived ') + recordKey + ': ' + n + ' page' + (n === 1 ? '' : 's'));
  }
} finally {
  if (!dryRun) endBatch();
}

// Records deleted from the database are not re-archived above, but their archived copy still needs the revision in
// force on its submission date: work it out from the archived entries' own dates.
let stampedDeleted = 0;
if (!dryRun) {
  const idx = readIndex(root);
  for (const e of idx) {
    if (e.type !== 'completed-record' || (onlyRecord && e.key !== onlyRecord)) continue;
    // Also re-checked when a revision is already stamped: a later correction in the log can change it.
    let data = null;
    const file = path.join(root, e.jsonPath);
    const readData = () => { if (!data) { try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { data = {}; } } return data; };
    const day = e.revisionDay || (readData().entries || []).map((x) => dayOf(x.submissionDate) || dayOf(x.submittedAt) || dayOf(x.createdAt)).filter(Boolean).sort()[0] || readData().date;
    if (!day) continue;
    const { revision, revisionDate } = revisionOn(e.key, day, configForDay(e.key, day, revisionsByKey.get(e.key) || []));
    if (e.revision === revision && (e.revisionDate || null) === revisionDate) continue;
    readData();
    if (!data.entries) continue;
    Object.assign(data, { revision, revisionDay: day });
    fs.writeFileSync(file, JSON.stringify(data, null, 2));
    Object.assign(e, { revision, revisionDate, revisionDay: day });
    stampedDeleted++;
  }
  if (stampedDeleted) {
    fs.writeFileSync(path.join(root, 'index.json.tmp'), JSON.stringify(idx, null, 1));
    fs.renameSync(path.join(root, 'index.json.tmp'), path.join(root, 'index.json'));
    console.log(`revision set or corrected on ${stampedDeleted} archived record(s) not re-archived this run`);
  }
}
console.log(`${dryRun ? 'would archive' : 'archived'} ${archived} pages (${entriesTotal} entries seen), unchanged ${unchanged}, CSV files updated ${csvWritten}` + (failed ? `, FAILED ${failed}` : ''));
await prisma.$disconnect();
if (failed) process.exit(1);
