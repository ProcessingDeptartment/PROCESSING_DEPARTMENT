// Organises archived PDFs into two export folders inside 27. Completed records:
//
//   <COMPLETED_RECORDS_DIR>\<jobNo>\<RecordTitle> - <date>.pdf
//       One folder per job number; every verified record entry for that job.
//
//   <COMPLETED_RECORDS_DIR>\Monitoring\<Record Name>\<YYYY-MM>.pdf
//       One file per month per monitoring record, named by the month of the latest
//       verification (so the file only appears once all entries are signed off).
//
// Always replaces existing files -- re-running is safe. Where several archive entries map to the same file, the most
// recently archived wins. Afterwards, any PDF this export would name (pattern below) that was NOT written this run is
// outdated and is removed, with empty job folders; files named any other way (e.g. hand-filed scans) are left alone.
// Needs COMPLETED_RECORDS_DIR in .env (or the environment). Runs after archive-pdfs.mjs.
//
//   node scripts/export-pdfs.mjs [--archive-out "<path>"] [--dry-run]

import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const argv = process.argv.slice(2);
const dryRun = argv.includes('--dry-run');
const ao = argv.indexOf('--archive-out');
if (ao !== -1 && argv[ao + 1]) process.env.ARCHIVE_OUT = argv[ao + 1];

const require = createRequire(import.meta.url);
const { archiveRoot, readIndex } = require('./archive-writer.js');
const { jobNoOf, loadRecordConfig } = require('../src/archive-completed-record.js');

// ── Config ───────────────────────────────────────────────────────────────────

function loadEnv() {
  try {
    const text = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.env'), 'utf8');
    for (const line of text.split(/\r?\n/)) {
      const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
    }
  } catch {}
}
loadEnv();

const ARCHIVE = archiveRoot();
const EXPORT = process.env.COMPLETED_RECORDS_DIR;
if (!EXPORT) {
  console.error('COMPLETED_RECORDS_DIR is not set in .env');
  process.exit(1);
}

// ── Helpers ──────────────────────────────────────────────────────────────────

const readJson = (rel) => { try { return JSON.parse(fs.readFileSync(path.join(ARCHIVE, rel), 'utf8')); } catch { return null; } };
const safeFile = (s) => String(s).replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').trim();
const engineOfDef = (cfg) => (/ml/i.test(String((cfg || {}).mount || '')) || (cfg || {}).entryFields ? 'log' : 'form');

// dest (lower-cased, Windows paths are case-insensitive) -> { src, dest, at }: newest archived source wins.
const planned = new Map();
function plan(src, dest, at) {
  const k = dest.toLowerCase(), cur = planned.get(k);
  if (!cur || (at || '') > (cur.at || '')) planned.set(k, { src, dest, at, kind: cur ? cur.kind : null });
  return planned.get(k);
}

function copyPdf(src, dest) {
  if (dryRun) return true;
  try {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    return true;
  } catch (e) {
    console.warn('  copy failed:', dest, e.message);
    return false;
  }
}

// ── Build export ─────────────────────────────────────────────────────────────

const index = readIndex(ARCHIVE);

// Pre-build a set of completed job numbers for records that gate other records.
// Key: "recordKey|jobNo" — used to check prerequisites before exporting.
const completedJobs = new Set(
  index
    .filter(e => e.type === 'completed-record')
    .map(e => e.key + '|' + e.label)
);

// Prerequisites: a record listed here is only exported when every listed prerequisite
// also has a completed entry for the same job number.
const PREREQUISITES = {
  'drying-process': ['dried-abalone-transfer'],
  'dry-monitoring': ['dried-abalone-transfer'],
};

// Monitoring: group all index entries by (recordKey, submissionMonth) first so we
// can find the latest verification date across all entries of that month.
// Map key: `${recordKey}|${submissionMonth}`
const monGroups = new Map();

let jobsCopied = 0, monitoringCopied = 0, jobsSkipped = 0, jobsHeld = 0;
const held = new Set();

for (const e of index) {
  if (e.type !== 'completed-record') continue;
  if (!Array.isArray(e.pdfPaths) || !e.pdfPaths.length) continue;

  const cfg = loadRecordConfig(e.key) || {};

  // Job-linked: any record with a batchField goes into the job number folder.
  // Records without a batchField (pure monitoring logs) go to Monitoring.
  if (!cfg.batchField) {
    // Extract submission month from jsonPath, e.g. "json/completed-records/water-monitoring/2026-11/..."
    const m = e.jsonPath.match(/\/(\d{4}-\d{2})\//);
    if (!m) continue;
    const submissionMonth = m[1];
    const gk = e.key + '|' + submissionMonth;
    if (!monGroups.has(gk)) {
      monGroups.set(gk, {
        key: e.key,
        submissionMonth,
        recordName: safeFile(cfg.title || e.key),
        entries: [],
      });
    }
    monGroups.get(gk).entries.push(e);
    continue;
  }

  // ── Job-linked record ──────────────────────────────────────────────────────
  // Labels are now just the job number (e.g. "DPR01199"). Old labels had a JOBNO_YYYY-MM-DD
  // format; support both so old index entries still export correctly.
  const labelMatch = e.label && e.label.match(/^(.+?)_(\d{4}-\d{2}-\d{2})$/);
  const jobNo = labelMatch ? labelMatch[1] : (e.label || null);
  // Date: from label suffix (old format), or from the archived data's date field, or archivedAt.
  let dateStr = labelMatch ? labelMatch[2] : null;
  if (!dateStr) {
    const data = readJson(e.jsonPath);
    dateStr = (data && data.date) || (e.archivedAt ? e.archivedAt.slice(0, 10) : null);
  }
  if (!jobNo || !dateStr) { jobsSkipped++; continue; }

  // Stable filename: REC 7.4.1_Drying Process_DPR01199.pdf
  const stableName = safeFile((cfg.docCode || e.key) + '_' + (cfg.title || e.key) + '_' + jobNo);

  // Route to subfolder by job number prefix:
  //   CPR* → Canning Jobs/Abagold    3CP* → Canning Jobs/Third party
  //   DPR* → Drying Jobs/Abagold     3DP* → Drying Jobs/Third party
  function jobSubdir(jn) {
    if (/^CPR/i.test(jn)) return path.join('Canning Jobs', 'Abagold');
    if (/^3CP/i.test(jn)) return path.join('Canning Jobs', 'Third party');
    if (/^DPR/i.test(jn)) return path.join('Drying Jobs', 'Abagold');
    if (/^3DP/i.test(jn)) return path.join('Drying Jobs', 'Third party');
    return jobNo; // unknown prefix: flat (old behaviour)
  }
  const jobDir = path.join(EXPORT, jobSubdir(jobNo), jobNo);

  // Gate: hold back until every prerequisite record is completed for this job. A copy already there is still the
  // current record (not an outdated one), so cleanup leaves it.
  const prereqs = PREREQUISITES[e.key] || [];
  if (prereqs.some(p => !completedJobs.has(p + '|' + jobNo))) { held.add(path.join(jobDir, stableName + '.pdf').toLowerCase()); jobsHeld++; continue; }

  const src = e.pdfPaths.map((p) => path.join(ARCHIVE, p)).find((f) => fs.existsSync(f));
  if (src) plan(src, path.join(jobDir, stableName + '.pdf'), e.archivedAt).kind = 'job';
}
for (const p of planned.values()) if (p.kind === 'job' && copyPdf(p.src, p.dest)) jobsCopied++;

// ── Monitoring export ─────────────────────────────────────────────────────────
for (const { key, submissionMonth, recordName, entries } of monGroups.values()) {
  // Find the latest verification date across all entries of this month.
  let latestVerifMonth = null;
  for (const e of entries) {
    const data = readJson(e.jsonPath);
    if (!data) continue;
    for (const entry of (data.entries || [])) {
      const vd = entry?.verification?.verifiedDate;
      if (vd && vd.slice(0, 7) > (latestVerifMonth || '')) latestVerifMonth = vd.slice(0, 7);
    }
  }
  const exportMonth = latestVerifMonth || submissionMonth;

  // Pick the most recently archived PDF that exists on disk.
  const sorted = [...entries].sort((a, b) => (b.archivedAt || '').localeCompare(a.archivedAt || ''));
  let srcPdf = null;
  outer: for (const e of sorted) {
    for (const p of (e.pdfPaths || [])) {
      const f = path.join(ARCHIVE, p);
      if (fs.existsSync(f)) { srcPdf = f; break outer; }
    }
  }
  if (!srcPdf) continue;

  const dest = path.join(EXPORT, 'Monitoring', recordName, exportMonth + '.pdf');
  plan(srcPdf, dest, '').kind = 'mon';
  if (copyPdf(srcPdf, dest)) monitoringCopied++;
}

// ── Clean up outdated copies ──────────────────────────────────────────────────
// Only names this export produces: "<doc>_<title>_<JOBNO>.pdf" in that job's folder, the older
// "<title> - <date>.pdf" / "<title> (..).pdf" job files, and Monitoring\<record>\<YYYY-MM>.pdf.
const ours = (rel) => {
  const parts = rel.split(path.sep), file = parts.at(-1), folder = parts.at(-2) || '';
  if (parts[0] === 'Monitoring') return parts.length === 3 && /^\d{4}-\d{2}\.pdf$/i.test(file);
  return parts.length >= 2 && (file.toLowerCase().endsWith('_' + folder.toLowerCase() + '.pdf') || / - \d{4}-\d{2}-\d{2}\.pdf$/i.test(file) || / \(.*\)\.pdf$/i.test(file));
};
const removed = [], foreign = [];
const walk = (dir) => {
  let list = []; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const d of list) {
    const full = path.join(dir, d.name);
    if (d.isDirectory()) {
      walk(full);
      if (!dryRun) { try { if (!fs.readdirSync(full).length) fs.rmdirSync(full); } catch {} }
      continue;
    }
    if (!/\.pdf$/i.test(d.name) || planned.has(full.toLowerCase()) || held.has(full.toLowerCase())) continue;
    const rel = path.relative(EXPORT, full);
    if (!ours(rel)) { foreign.push(rel); continue; }
    removed.push(rel);
    if (!dryRun) { try { fs.rmSync(full); } catch (err) { console.warn('  could not remove:', rel, err.message); } }
  }
};
walk(EXPORT);

// ── Summary ───────────────────────────────────────────────────────────────────
console.log(`export: ${path.resolve(EXPORT)}${dryRun ? '  (dry run -- nothing copied or removed)' : ''}`);
console.log(`jobs: ${jobsCopied} PDFs copied${jobsSkipped ? ', ' + jobsSkipped + ' skipped (no job number)' : ''}${jobsHeld ? ', ' + jobsHeld + ' held back (prerequisite record not completed yet)' : ''}`);
console.log(`monitoring: ${monitoringCopied} PDFs copied`);
console.log(`outdated copies ${dryRun ? 'to remove' : 'removed'}: ${removed.length}`);
for (const r of removed) console.log('  - ' + r);
if (foreign.length) console.log(`left alone (not named by this export): ${foreign.length}\n` + foreign.map((r) => '  ? ' + r).join('\n'));
