/*
 * Full backup of the records database to a OneDrive-synced folder.
 *
 * WHY THIS EXISTS, AND WHAT IT IS NOT
 * Neon's history window is 6 hours. That is an UNDO buffer, not an archive -- it is what let us
 * recover a record deleted 3 hours earlier, and it would not have helped the next day. Nobody
 * sells 5 years of point-in-time recovery; a 5-year compliance requirement is met with backups,
 * which is what this is.
 *
 * Reads straight from Postgres via Prisma rather than through the API, so a backup does not
 * depend on the API being awake, on the access key, or on the free tier having spun the web
 * service back up. It needs DATABASE_URL in .env, the same one the API uses.
 *
 * Writes to a folder OUTSIDE the git repo but beside it, so backups are never committed to the
 * repository but do sit inside whatever synced/backed-up location the project lives in. Today
 * that is OneDrive, so they reach M365 with whatever retention IT already applies there.
 *
 * DELIBERATELY NO HARDCODED PATH. This project will move out of one person's OneDrive at handover,
 * and a baked-in personal path would either break then or -- worse -- keep quietly writing
 * somewhere the new owner cannot see. Resolution order:
 *   1. --out "<folder>"        one-off override
 *   2. BACKUP_DIR in .env      permanent override once the project moves somewhere unrelated
 *   3. ../RECORD BACKUPS       default, relative to the repo, so it follows the project as it moves
 *
 * WHAT IS IN THE FILE
 *   KeyValue, SubmissionDateField   the original two tables, at the top level (restore.js reads these)
 *   relational                      every OTHER public table, discovered from information_schema so
 *                                   new sub_* tables are picked up with no change here: RecordLink
 *                                   and the per-record sub_* submission tables and their _row
 *                                   children. Empty tables are listed in `counts` but carry no rows.
 *   definitions                     the definition layer (RecordDefinition / Section / Field /
 *                                   Autofill) is ~85% of the bytes and identical run to run, so it
 *                                   is written ONCE to definitions-<hash>.json beside the backups
 *                                   and each backup just names the file + its sha256. A new file
 *                                   appears only when the definitions actually change (a reseed).
 *   migrations                      names of the applied Prisma migrations, so a backup says which
 *                                   schema its relational tables belong to
 * All tables are read inside ONE repeatable-read transaction, so the file is a single consistent
 * snapshot rather than tables read a moment apart while a form is saving.
 * The relational tables are derived -- KeyValue is still the source of truth for submissions, and
 * the definitions rebuild from data/record-definitions.json -- so restore.js stays KeyValue-only.
 * They are here so nothing that lives only in those tables can be lost, and so a rebuild can be
 * checked against what was there.
 *
 * Each run writes one timestamped file and refreshes `latest.json`. Files are small -- the whole
 * database is well under a megabyte -- so nothing is pruned; five years of daily runs is a few
 * thousand small files.
 *
 * Every backup is verified after writing: re-read from disk, re-parsed, and row counts compared
 * against what was exported. An unverified backup is not a backup.
 *
 * Usage:  node scripts/backup.js  [--out "<folder>"]
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEF_TABLES = ['RecordDefinition', 'RecordSectionDef', 'RecordFieldDef', 'RecordAutofillDef'];
// Append-only history (rows are added, never edited): kept once in history/<table>/<YYYY-MM>.jsonl beside the
// backups, and each run downloads only the rows added since the last run. KeyValueHistory stores the whole list
// before and after every save, so re-downloading it each time is what made the backup ~100 MB.
const APPEND_ONLY = ['KeyValueHistory', 'SubmissionHistory'];
const LOOKBACK = 500;   // ids are handed out before commit, so a row can land just below the last id seen
const { PrismaClient } = require('@prisma/client');

function outDir() {
  const i = process.argv.indexOf('--out');
  if (i !== -1 && process.argv[i + 1]) return process.argv[i + 1];
  if (process.env.BACKUP_DIR) return process.env.BACKUP_DIR;
  return path.resolve(__dirname, '..', '..', 'RECORD BACKUPS');
}

// 2026-08-26T14-32-05 -- filename-safe, and sorts chronologically as plain text.
function stamp() {
  return new Date().toISOString().replace(/\.\d+Z$/, '').replace(/:/g, '-');
}

async function main() {
  // dotenv isn't a dependency; read .env directly rather than adding one for this. Loaded
  // unconditionally (real env still wins) so BACKUP_DIR is picked up even when DATABASE_URL
  // happens to be set some other way.
  const envPath = path.join(__dirname, '..', '.env');
  if (fs.existsSync(envPath)) {
    fs.readFileSync(envPath, 'utf8').split(/\r?\n/).forEach((line) => {
      const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/i);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
    });
  }
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is not set (expected in .env) — cannot back up.');
    process.exit(1);
  }

  const prisma = new PrismaClient();
  const dir = outDir();
  fs.mkdirSync(dir, { recursive: true });
  const histRoot = path.join(dir, 'history');
  const histStateFile = path.join(histRoot, 'state.json');
  let histState = {};
  try { histState = JSON.parse(fs.readFileSync(histStateFile, 'utf8')); } catch {}

  // One snapshot for everything (see header). Raw SQL for the relational tables: there are 180+
  // generated models and their names are only known at runtime.
  const snap = await prisma.$transaction(async (tx) => {
    const keyValues = await tx.keyValue.findMany({ orderBy: { key: 'asc' } });
    const dateFields = await tx.submissionDateField.findMany({ orderBy: { id: 'asc' } });
    const names = (await tx.$queryRawUnsafe(
      `SELECT table_name AS t FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
         AND table_name NOT IN ('KeyValue', 'SubmissionDateField', '_prisma_migrations')
       ORDER BY table_name`
    )).map((r) => r.t).filter((t) => !APPEND_ONLY.includes(t));

    // Append-only history: only rows not already saved (see APPEND_ONLY), read by id in pages.
    const hist = {};
    for (const t of APPEND_ONLY) {
      const st = histState[t] || { lastId: 0, recent: [] };
      const known = new Set(st.recent);
      // Ids first (tiny), then the full rows of just the missing ones, 50 to a request.
      const ids = (await tx.$queryRawUnsafe(`SELECT id FROM "${t}" WHERE id > ${Math.max(0, st.lastId - LOOKBACK)} ORDER BY id`))
        .map((r) => Number(r.id)).filter((id) => !known.has(id));
      const fresh = [];
      for (let i = 0; i < ids.length; i += 50) {
        const [{ rows }] = await tx.$queryRawUnsafe(
          `SELECT COALESCE(json_agg(x ORDER BY x.id), '[]'::json) AS rows FROM "${t}" x WHERE x.id = ANY($1::int[])`, ids.slice(i, i + 50));
        fresh.push(...rows);
      }
      const [{ n }] = await tx.$queryRawUnsafe(`SELECT count(*)::int AS n FROM "${t}"`);
      hist[t] = { fresh, dbCount: n };
    }
    // Rows come back as JSON, so dates/times are already ISO strings.
    // Ordered by each table's first column (id / recordKey) so output is stable run to run.
    // Every reply is kept small, by TIME and by SIZE: Supabase cancels a long statement (57014) and drops the
    // connection on a very large reply. Small tables go 25 to a statement; a large table (KeyValueHistory keeps the
    // whole list before and after every save, so it grows fast) is read in pages of about PAGE_BYTES each.
    const firstCol = new Map((await tx.$queryRawUnsafe(
      `SELECT table_name AS t, column_name AS c FROM information_schema.columns
       WHERE table_schema = 'public' AND ordinal_position = 1`
    )).map((r) => [r.t, r.c]));
    const sizes = new Map((await tx.$queryRawUnsafe(
      `SELECT c.relname AS t, pg_total_relation_size(c.oid)::bigint AS bytes, GREATEST(c.reltuples, 0)::bigint AS rows
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r'`
    )).map((r) => [r.t, { bytes: Number(r.bytes), rows: Number(r.rows) }]));
    const BIG = 4 * 1024 * 1024, PAGE_BYTES = 8 * 1024 * 1024, CHUNK = 25;
    const relational = {}, counts = { KeyValue: keyValues.length, SubmissionDateField: dateFields.length };
    const small = names.filter((t) => ((sizes.get(t) || {}).bytes || 0) < BIG);
    const large = names.filter((t) => !small.includes(t));
    const rowsByTable = [];
    for (let i = 0; i < small.length; i += CHUNK) {
      const chunk = small.slice(i, i + CHUNK);
      rowsByTable.push(...await tx.$queryRawUnsafe(
        chunk.map((t) =>
          `SELECT '${t}' AS t, COALESCE(json_agg(x ORDER BY x."${firstCol.get(t)}"), '[]'::json) AS rows FROM "${t}" x`
        ).join(' UNION ALL ')
      ));
    }
    for (const t of large) {
      const { bytes, rows: est } = sizes.get(t);
      const perPage = Math.max(1, Math.floor(PAGE_BYTES / Math.max(1, bytes / Math.max(1, est))));
      const all = [];
      for (let off = 0; ; off += perPage) {
        const [{ rows }] = await tx.$queryRawUnsafe(
          `SELECT COALESCE(json_agg(x ORDER BY x."${firstCol.get(t)}"), '[]'::json) AS rows
           FROM (SELECT * FROM "${t}" ORDER BY "${firstCol.get(t)}" LIMIT ${perPage} OFFSET ${off}) x`);
        all.push(...rows);
        if (rows.length < perPage) break;
      }
      rowsByTable.push({ t, rows: all });
    }
    for (const { t, rows } of rowsByTable) {
      counts[t] = rows.length;
      if (rows.length) relational[t] = rows;
    }
    const migrations = (await tx.$queryRawUnsafe(
      `SELECT migration_name AS n FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY started_at`
    )).map((r) => r.n);
    return { keyValues, dateFields, relational, counts, migrations, hist };
  }, { isolationLevel: 'RepeatableRead', maxWait: 30000, timeout: 900000 });
  const { keyValues, dateFields, relational, counts, migrations, hist } = snap;

  // Append the new history rows to their month files, then check the files hold exactly what the database holds.
  const historyOut = {}, histBad = [], histNote = [];
  for (const t of APPEND_ONLY) {
    const { fresh, dbCount } = hist[t];
    const tDir = path.join(histRoot, t);
    fs.mkdirSync(tDir, { recursive: true });
    const byMonth = new Map();
    for (const r of fresh) { const m = String(r.at || '').slice(0, 7) || 'unknown'; if (!byMonth.has(m)) byMonth.set(m, []); byMonth.get(m).push(r); }
    for (const [m, rows] of byMonth) fs.appendFileSync(path.join(tDir, m + '.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');
    const st = histState[t] || { lastId: 0, recent: [] };
    const ids = [...st.recent, ...fresh.map((r) => r.id)];
    histState[t] = { lastId: Math.max(st.lastId, ...fresh.map((r) => r.id)), recent: ids.slice(-2000), deletedSeen: st.deletedSeen || 0 };
    let saved = 0;
    for (const f of fs.readdirSync(tDir).filter((f) => f.endsWith('.jsonl'))) {
      const buf = fs.readFileSync(path.join(tDir, f));
      for (let i = 0; i < buf.length; i++) if (buf[i] === 10) saved++;
    }
    // Fewer rows on file than in the database = rows missing from the backup (a failure). More = rows deleted from
    // the database after they were backed up: kept here on purpose (that is what the history is for), noted once --
    // the count already reported is remembered in state.json, so only newly deleted rows are noted again.
    const extra = Math.max(0, saved - dbCount);
    if (saved < dbCount) histBad.push(`${t} (files ${saved}, database ${dbCount})`);
    else if (extra > histState[t].deletedSeen) histNote.push(`${t}: ${extra - histState[t].deletedSeen} more row(s) deleted from the database since the last backup (kept in the backup)`);
    histState[t].deletedSeen = extra;
    counts[t] = dbCount;
    historyOut[t] = { dir: 'history/' + t, rows: dbCount, lastId: histState[t].lastId, addedThisRun: fresh.length };
  }
  fs.writeFileSync(histStateFile, JSON.stringify(histState), 'utf8');

  // Definition layer -> its own content-addressed file (see header).
  const defTables = {};
  for (const t of DEF_TABLES) { if (relational[t]) { defTables[t] = relational[t]; delete relational[t]; } }
  const defJson = JSON.stringify(defTables);
  const defHash = crypto.createHash('sha256').update(defJson, 'utf8').digest('hex');
  const defFile = `definitions-${defHash.slice(0, 12)}.json`;
  const defPath = path.join(dir, defFile);
  const defIsNew = !fs.existsSync(defPath);
  if (defIsNew) fs.writeFileSync(defPath, defJson, 'utf8');

  const payload = {
    takenAt: new Date().toISOString(),
    source: 'neon/production',
    counts,
    migrations,
    definitions: { file: defFile, sha256: defHash },
    history: historyOut,
    KeyValue: keyValues,
    SubmissionDateField: dateFields,
    relational
  };

  const file = path.join(dir, `records-backup-${stamp()}.json`);
  fs.writeFileSync(file, JSON.stringify(payload, null, 2), 'utf8');
  fs.writeFileSync(path.join(dir, 'latest.json'), JSON.stringify(payload, null, 2), 'utf8');

  // Verify: read it back off disk and confirm it parses and still has everything.
  const check = JSON.parse(fs.readFileSync(file, 'utf8'));
  const bad = [];
  if (check.KeyValue.length !== keyValues.length) bad.push('KeyValue');
  if (check.SubmissionDateField.length !== dateFields.length) bad.push('SubmissionDateField');
  const defCheckRaw = fs.readFileSync(defPath, 'utf8');
  const defCheck = JSON.parse(defCheckRaw);
  if (crypto.createHash('sha256').update(defCheckRaw, 'utf8').digest('hex') !== check.definitions.sha256) bad.push('definitions (hash)');
  bad.push(...histBad);
  for (const [t, n] of Object.entries(counts)) {
    if (t === 'KeyValue' || t === 'SubmissionDateField' || APPEND_ONLY.includes(t)) continue;
    const got = DEF_TABLES.includes(t) ? (defCheck[t] || []).length : ((check.relational || {})[t] || []).length;
    if (got !== n) bad.push(t);
  }
  const ok = bad.length === 0;

  const kb = (fs.statSync(file).size / 1024).toFixed(1);
  console.log(`${ok ? 'OK  ' : 'FAIL'}  ${path.basename(file)}  (${kb} KB)`);
  const relTables = Object.keys(counts).length - 2;
  const relRows = Object.entries(counts).reduce((n, [t, c]) => n + (t === 'KeyValue' || t === 'SubmissionDateField' ? 0 : c), 0);
  const nonEmpty = Object.keys(relational).length + Object.keys(defTables).length;
  console.log(`      KeyValue: ${keyValues.length}   SubmissionDateField: ${dateFields.length}`);
  console.log(`      relational: ${relRows} rows across ${nonEmpty} non-empty of ${relTables} tables   (schema: ${migrations[migrations.length - 1] || 'unknown'})`);
  console.log(`      definitions: ${defFile}  (${defIsNew ? 'NEW - definitions changed since last backup' : 'unchanged, reused'})`);
  for (const [t, h] of Object.entries(historyOut)) console.log(`      ${t}: ${h.addedThisRun} new row(s) added, ${h.rows} in total  (history\\${t})`);
  if (!ok) console.log(`      MISMATCH after re-read: ${bad.join(', ')}`);
  for (const n of histNote) console.log(`      note: ${n}`);
  console.log(`      -> ${dir}`);

  // Log the run in the database so the API status page can show the latest archive (the API
  // can't see this folder). A failure here must never fail the backup itself.
  try {
    await prisma.backupRun.create({ data: {
      file: path.basename(file), sizeKb: Number(kb), ok,
      rows: Object.values(counts).reduce((a, b) => a + b, 0), host: require('os').hostname(),
    } });
  } catch (e) {
    // Prisma messages start with a blank line; show the code and the last non-empty line.
    const msg = e.message.split('\n').map((l) => l.trim()).filter(Boolean).pop() || '';
    console.warn(`      (could not log run to BackupRun: ${e.code ? e.code + ' ' : ''}${msg})`);
  }

  await prisma.$disconnect();
  if (!ok) process.exit(1);
}

main().catch(async (e) => {
  console.error('BACKUP FAILED:', e.message);
  process.exit(1);
});
