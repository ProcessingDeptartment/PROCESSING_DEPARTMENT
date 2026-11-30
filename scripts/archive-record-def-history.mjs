// Archive every REVISION of every record template (MD/10_Archive-System.md): for each revision, the latest version
// of public/data/record-defs/<key>.json committed while that revision was in force. Reads the git history, so nothing
// depends on what happened to be live when an archive ran. Older versions of the same revision are moved to
// _superseded-versions/ (not deleted). Archive-pdfs.mjs then makes a PDF of each new entry. Safe to re-run.
//
// Revision of a version = the highest revision logged in document_revision:<key> on or before the commit date,
// else the template's docRevisionStart. Label: <docCode>_rev<N>_<commit date>[_<hash>].
//
//   node scripts/archive-record-def-history.mjs [--archive-out "<path>"] [--dry-run] [--no-db]

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const noDb = args.includes('--no-db');
const argOut = args.indexOf('--archive-out');
if (argOut !== -1) {
  if (!args[argOut + 1]) { console.error('--archive-out needs a path'); process.exit(1); }
  process.env.ARCHIVE_OUT = args[argOut + 1];
}

const require = createRequire(import.meta.url);
const { writeArchiveEntry, buildHtmlPage, recordDefToHtml, archiveRoot, safeSegment, readIndex, beginBatch, endBatch } = require('./archive-writer.js');

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFS = 'public/data/record-defs';
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const git = (a, input) => execFileSync('git', a, { cwd: ROOT, input, maxBuffer: 1 << 30 });

// 1. Every (commit, blob) for the top-level template files, oldest first. One git call, not one per version.
const log = git(['log', '--reverse', '--no-renames', '--raw', '--no-abbrev', '--format=@@%H %cI', '--', DEFS + '/*.json']).toString();
const versions = [];
let commit = null, when = null;
for (const line of log.split('\n')) {
  if (line.startsWith('@@')) { [commit, when] = line.slice(2).split(' '); continue; }
  const m = /^:\S+ \S+ \S+ (\S+) [AMT]\t(.+)$/.exec(line);
  if (!m || /\/snapshots\//.test(m[2]) || path.posix.dirname(m[2]) !== DEFS) continue;
  versions.push({ commit, when, blob: m[1], key: decodeURIComponent(path.posix.basename(m[2], '.json')) });
}

// 2. Read all distinct blobs in one stream.
const blobs = [...new Set(versions.map((v) => v.blob))];
const content = new Map();
if (blobs.length) {
  const buf = git(['cat-file', '--batch'], blobs.join('\n') + '\n');
  let at = 0;
  while (at < buf.length) {
    const nl = buf.indexOf(10, at);
    const [id, , size] = buf.slice(at, nl).toString().split(' ');
    const n = Number(size);
    content.set(id, buf.slice(nl + 1, nl + 1 + n).toString('utf8'));
    at = nl + 1 + n + 1;
  }
}

// 3. Revision logs from the database (read-only).
const revLog = new Map();
if (!noDb) {
  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient();
  const rows = await prisma.keyValue.findMany({ where: { key: { startsWith: 'document_revision:' } }, select: { key: true, value: true } });
  for (const r of rows) {
    let list; try { list = JSON.parse(r.value); } catch { continue; }
    if (!Array.isArray(list)) continue;
    revLog.set(r.key.slice('document_revision:'.length), list.map((e) => {
      const t = Number(e.changedAt);
      return { rev: Number(e.revisionNumber), at: Number.isFinite(t) ? (t < 1e12 ? t * 1000 : t) : Date.parse(e.changedAt) };
    }).filter((e) => Number.isFinite(e.rev) && Number.isFinite(e.at)));
  }
  await prisma.$disconnect();
}
const revisionAt = (key, cfg, whenMs) => revisionInfo(key, cfg, whenMs).rev;
// Revision in force at a time, and the date of that revision's log entry (null when it is the template's start).
const revisionInfo = (key, cfg, whenMs) => {
  const hits = (revLog.get(key) || []).filter((e) => e.at <= whenMs).sort((a, b) => a.rev - b.rev || a.at - b.at);
  if (hits.length) return { rev: hits.at(-1).rev, date: new Date(hits.at(-1).at).toISOString().slice(0, 10) };
  return { rev: Number.isInteger((cfg || {}).docRevisionStart) ? cfg.docRevisionStart : 1, date: null };
};
// Date a revision came into force, from the log (for templates, whose own date is just when they were saved).
const revisionDateOf = (key, rev) => {
  const hit = (revLog.get(key) || []).filter((e) => e.rev === rev).sort((a, b) => a.at - b.at)[0];
  return hit ? new Date(hit.at).toISOString().slice(0, 10) : null;
};

// 4. Archive anything not already there. Existing entries were hashed either on the raw file or on re-stringified JSON.
const root = archiveRoot();
console.log('archive: ' + root + (dryRun ? '  (dry run -- nothing will be written)' : '') + (noDb ? '  (no revision log: docRevisionStart only)' : ''));
let superseded = [];
try { superseded = JSON.parse(fs.readFileSync(path.join(root, '_superseded-versions', 'index.json'), 'utf8')); } catch {}
const index = readIndex(root).filter((e) => e.type === 'record-def');
const have = new Set([...index, ...superseded].map((e) => e.key + '|' + e.sha256));
const labels = new Set(index.map((e) => e.key + '|' + e.label));

// Only the latest version of each revision is archived.
const latest = new Map();
for (const v of versions) {
  let cfg; try { cfg = JSON.parse(content.get(v.blob)); } catch { continue; }   // a broken commit (later fixed)
  v.cfg = cfg; v.key = cfg.recordKey || v.key; v.rev = revisionAt(v.key, cfg, Date.parse(v.when));
  latest.set(v.key + '|' + v.rev, v);                                             // oldest first, so the last one wins
}
// A revision raised in the app after the form file last changed has no file version of its own: the current file
// is what is in force under it, so file that under the new revision too.
const newest = new Map();
for (const v of versions) if (v.cfg) newest.set(v.key, v);
for (const v of newest.values()) {
  const rev = revisionAt(v.key, v.cfg, Date.now());
  if (rev !== v.rev && !latest.has(v.key + '|' + rev)) latest.set(v.key + '|' + rev, { ...v, rev, when: new Date().toISOString(), revisedOnly: true });
}

let archived = 0, unchanged = 0, failed = 0;
const perKey = {};
if (!dryRun) beginBatch();
try {
  for (const v of latest.values()) {
    const { cfg, key, rev } = v;
    const raw = content.get(v.blob);
    const hash = sha(JSON.stringify(cfg));
    if (v.revisedOnly ? index.some((e) => e.key === key && e.revision === rev)
      : (have.has(key + '|' + hash) || have.has(key + '|' + sha(raw)))) { unchanged++; continue; }
    have.add(key + '|' + hash);

    const date = v.when.slice(0, 10);
    let label = safeSegment((cfg.docCode || key) + '_rev' + rev + '_' + date);
    if (labels.has(key + '|' + label)) label += '_' + hash.slice(0, 7);
    labels.add(key + '|' + label);

    perKey[key] = (perKey[key] || 0) + 1;
    if (dryRun) { archived++; continue; }
    const title = [cfg.docCode, cfg.title || key].filter(Boolean).join(' — ') + ` (record template, rev ${rev}, ${date})`;
    const entry = writeArchiveEntry({
      type: 'record-def', key, label, title, data: cfg,
      meta: { sha256: hash, revision: rev, revisionDate: revisionDateOf(key, rev), commit: v.commit.slice(0, 7), committedAt: v.when },
      html: buildHtmlPage({ title, archivedAt: v.when, bodyHtml: recordDefToHtml(cfg) }),
    });
    if (entry) archived++; else failed++;
  }
} finally {
  if (!dryRun) endBatch();
}

for (const [k, n] of Object.entries(perKey).sort()) console.log(`  ${k}: ${n}`);
console.log(`${dryRun ? 'would archive' : 'archived'} ${archived}, unchanged ${unchanged}` + (failed ? `, FAILED ${failed}` : '') + `  (${versions.length} versions in history)`);

// 5. One version per revision: keep the latest, move the rest (html, json, pdfs) to _superseded-versions/ with
// their own index there, so nothing is destroyed. Entries archived before revisions were tracked are matched to
// their git version by content hash; anything unmatched is dated by when it was archived.
const byHash = new Map();
for (const v of versions) {
  const raw = content.get(v.blob);
  let cfg; try { cfg = JSON.parse(raw); } catch { continue; }
  const info = { when: v.when, rev: revisionAt(cfg.recordKey || v.key, cfg, Date.parse(v.when)) };
  byHash.set(sha(raw), info); byHash.set(sha(JSON.stringify(cfg)), info);
}
const readArchived = (rel) => { try { return JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8')); } catch { return {}; } };
const all = readIndex(root);
const groups = new Map();
for (const e of all) {
  if (e.type !== 'record-def') continue;
  const known = byHash.get(e.sha256);
  const when = e.committedAt || (known && known.when) || e.archivedAt;
  const rev = Number.isInteger(e.revision) ? e.revision : known ? known.rev : revisionAt(e.key, readArchived(e.jsonPath), Date.parse(when));
  const g = e.key + '|' + rev;
  if (!groups.has(g)) groups.set(g, []);
  groups.get(g).push({ e, rev, t: Date.parse(when) || 0 });
}
const drop = new Set();
let stamped = 0;
for (const list of groups.values()) {
  list.sort((a, b) => b.t - a.t);
  const keep = list[0].e;
  if (!Number.isInteger(keep.revision)) { keep.revision = list[0].rev; stamped++; }
  const rd = revisionDateOf(keep.key, keep.revision);
  if ((keep.revisionDate || null) !== rd) { keep.revisionDate = rd; stamped++; }
  for (const x of list.slice(1)) drop.add(x.e);
}
console.log(`one version per revision: ${groups.size} revisions kept, ${dryRun ? 'would move' : 'moving'} ${drop.size} older versions to _superseded-versions`);
if (!dryRun && (drop.size || stamped)) {
  const SUP = '_superseded-versions';
  const moved = [];
  for (const e of drop) {
    for (const rel of [e.htmlPath, e.jsonPath, ...(e.pdfPaths || [])].filter(Boolean)) {
      const from = path.join(root, rel), to = path.join(root, SUP, rel);
      if (!fs.existsSync(from)) continue;
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.renameSync(from, to);
    }
    moved.push({ ...e, supersededAt: new Date().toISOString() });
  }
  const supIndex = path.join(root, SUP, 'index.json');
  let prev = []; try { prev = JSON.parse(fs.readFileSync(supIndex, 'utf8')); } catch {}
  fs.mkdirSync(path.dirname(supIndex), { recursive: true });
  fs.writeFileSync(supIndex, JSON.stringify([...moved, ...prev], null, 1));
  const tmp = path.join(root, 'index.json.tmp');
  fs.writeFileSync(tmp, JSON.stringify(all.filter((e) => !drop.has(e)), null, 1));
  fs.renameSync(tmp, path.join(root, 'index.json'));
}
if (failed) process.exit(1);
