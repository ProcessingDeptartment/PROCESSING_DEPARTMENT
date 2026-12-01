// Storage API for the facility records system. Implements the exact contract expected by
// public/lib/api-backend.js (see BACKEND_INTEGRATION.md): get/set/remove by key, and
// getByPrefix in one round trip. Backed by Postgres (Neon) via Prisma.
//
// Any key written under the 'formrecord:' or 'monitoring_log:' prefix (see
// public/lib/form-record.js and public/lib/monitoring-log.js -- each key holds the whole array of
// entries for one record) also gets its date fields pulled out into SubmissionDateField, using
// data/date-field-classification.csv for the field label/classification and
// data/record-key-map.json to resolve which actual record the key came from (several forms share
// field keys like "date" or "receivingDate", so the field key alone can't identify the record).
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const { PrismaClient } = require('@prisma/client');
const dateFieldMap = require('./date-field-map');
const recordKeyMap = require('./record-key-map');
const { assembleRecordConfig } = require('./record-def');
const { validateWrite, requiredWhenRefusal, ENFORCE: VALIDATE_ENFORCE } = require('./validate-submission');
const { recordEntryHistory, mount: mountEntryHistory } = require('./submission-history');
const { entriesInOrder } = require('./submission-read');
// TABLES_AUTHORITATIVE=1: the sub_* tables are updated INSIDE the save's transaction (so they can never lag the list)
// and the guards / per-entry merge read the entries back from the tables. Off by default.
const TABLES_AUTH = process.env.TABLES_AUTHORITATIVE === '1';
// Derived-table syncs finish after the reply (set SAVE_SYNC_BACKGROUND=0 to make saves wait for them again).
const SYNC_BACKGROUND = process.env.SAVE_SYNC_BACKGROUND !== '0';
const pendingSyncs = new Set();
const syncQueues = new Map();
function queueDerived(key, fn) {
  const task = (syncQueues.get(key) || Promise.resolve()).then(fn).catch((e) => console.error('derived sync failed', e));
  syncQueues.set(key, task);
  pendingSyncs.add(task);
  task.finally(() => { pendingSyncs.delete(task); if (syncQueues.get(key) === task) syncQueues.delete(key); });
}
const drainSyncs = () => Promise.allSettled([...pendingSyncs]);   // used on shutdown so a deploy cannot cut a sync short
// the stored entries as the JSON string the guards expect: from the tables when authoritative, else the saved list
async function storedValue(db, key, blobRow) {
  if (TABLES_AUTH) {
    const m = /^(formrecord:|monitoring_log:)(.+)$/.exec(key);
    if (m) { try { const arr = await entriesInOrder(db, m[2]); if (arr) return JSON.stringify(arr); } catch (e) { console.error('entriesInOrder failed (using the saved list)', e.message); } }
  }
  return blobRow ? blobRow.value : null;
}
const { syncRecordLinks } = require('./record-links');
const { syncSubmissionRows } = require('./submission-store');
const { syncStockLinks } = require('./stock-link');
const { syncLotBarcodes, guardLotBarcode, INTAKE_KEY: LOT_BARCODE_KEY } = require('./barcode-trace');
const { syncClosedBoxes } = require('./closed-box');
const { boxesForJob } = require('./recall-boxes');
const { boxReport } = require('./box-report');
const { awaitingBoxes, syncBoxInspections } = require('./box-inspection');
const { syncSubmissionDates } = require('./submission-dates');
const { syncGovernanceKey, isGovernanceKey } = require('./governance-store');
const { maybeArchiveOnVerify, jobNoOf } = require('./archive-completed-record');
const dryGuard = require('./drying-process-guard');
const entryLossGuard = require('./entry-loss-guard');
const crateGuard = require('./crate-number-guard');
const stockGuard = require('./dry-stock-guard');

// Query events feed the status page's query counter (src/status-page.js); emit:'event' logs nothing.
const prisma = new PrismaClient({ log: [{ emit: 'event', level: 'query' }] });
const dateFields = dateFieldMap.load();
const recordKeys = recordKeyMap.load();
const PORT = process.env.PORT || 3001;

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));

/* ---------------------------------------------------------------------------------------------
 * Shared-key auth.
 *
 * Set API_KEY in the Render dashboard to turn this on. It is deliberately tolerant of being
 * unset: the client ships the header before the key is configured, so enabling it is a one-step
 * dashboard change that never leaves the site briefly broken between two deploys.
 *
 * WHAT THIS IS AND ISN'T: this is a device-level shared secret, not user identity. It stops the
 * API being read or wiped by anyone who simply has the URL. It does NOT stop someone who can
 * already use the site from reading the key out of their own browser. Real per-user auth needs
 * Entra ID, and until that exists there is nothing server-side to bind a request to a person --
 * auth.js is a client-side shared password and permission-rules.js is a client-side role picker,
 * so neither can be enforced here. Treat this as a lock on the front door, not an audit trail.
 * ------------------------------------------------------------------------------------------- */
const API_KEY = process.env.API_KEY || '';
if (!API_KEY) {
  console.warn('*** API_KEY is not set — the API is running UNPROTECTED. Set API_KEY in the Render dashboard to require a key. ***');
}

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
if (!ADMIN_PASSWORD) {
  console.warn('*** ADMIN_PASSWORD is not set — admin login will always fail. Set ADMIN_PASSWORD in the Render dashboard. ***');
}

function tokenMatches(token) {
  if (!token || token.length !== API_KEY.length) return false; // length check first: timingSafeEqual throws on a mismatch
  return crypto.timingSafeEqual(Buffer.from(token), Buffer.from(API_KEY));
}

function passwordMatches(input, stored) {
  if (!input || !stored) return false;
  const a = Buffer.from(input);
  const b = Buffer.from(stored);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

app.use('/api', (req, res, next) => {
  if (!API_KEY) return next();                    // not configured yet
  if (req.method === 'OPTIONS') return next();    // CORS preflight carries no Authorization header
  if (req.path === '/health') return next();      // uptime probes must stay reachable
  if (req.path === '/auth/admin-login') return next(); // public endpoint — password checked inside
  if (req.path === '/auth/device-enroll') return next(); // public — passkey checked inside
  if (req.path.startsWith('/handovers')) return next();  // browser-submitted shift handovers
  // the local photo archive agent carries its own key instead (src/submission-images.js)
  if (require('./submission-images').isArchiveRequest(req)) return next();
  const header = req.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (tokenMatches(token)) return next();
  return res.status(401).json({ ok: false, error: 'unauthorised' });
});

// Admin UI login — checks ADMIN_PASSWORD env var server-side so the password never ships in JS.
app.post('/api/auth/admin-login', (req, res) => {
  const { password } = req.body || {};
  if (!ADMIN_PASSWORD) return res.status(503).json({ ok: false, error: 'Admin login not configured on the server' });
  if (!passwordMatches(password, ADMIN_PASSWORD)) {
    return res.status(401).json({ ok: false, error: 'Incorrect password' });
  }
  res.json({ ok: true });
});

// Status dashboard at GET / plus request/query timing for it. Mounted before the routes so the
// timing middleware sees every request.
require('./status-page').mount(app, prisma, {
  drain: drainSyncs,
  version: require('../package.json').version,
  authOn: !!API_KEY,
  validateEnforce: VALIDATE_ENFORCE,
  siteUrl: process.env.SITE_URL || '',
});

app.get('/api/storage/key/:key', async (req, res) => {
  try {
    const row = await prisma.keyValue.findUnique({ where: { key: req.params.key } });
    // Missing key is normal (pages probe optional keys like doc_header:*), so answer 200 with a
    // null value rather than 404 -- browsers log every 404 as a console error, which buries real ones.
    if (!row) return res.json({ value: null });
    res.json({ value: row.value });
  } catch (e) {
    console.error('GET key failed', e);
    res.status(500).json(null);
  }
});

async function handlePut(req, res) {
  try {
    let { value } = req.body;
    if (typeof value !== 'string') return res.status(400).json({ ok: false });
    const clientValue = value;   // what the browser sent, before any guard rewrites it

    // REC 7.4.1 Drying Process: server-side stamps, locks, one Yes per movement, per-job steam numbers.
    if (req.params.key === dryGuard.KEY) {
      const prevRow = await prisma.keyValue.findUnique({ where: { key: req.params.key } });
      const g = dryGuard.guardWrite(prevRow ? prevRow.value : null, value);
      if (!g.ok) {
        console.warn('PUT', req.params.key, 'REFUSED by drying-process guard:', g.error);
        return res.status(g.status).json({ ok: false, guard: true, error: g.error });
      }
      value = g.value;
    }

    // REC 7.1.2 Abalone Receiving: one main (lot) barcode per job. Refused with a message the form shows.
    if (req.params.key === LOT_BARCODE_KEY) {
      const prevRow = await prisma.keyValue.findUnique({ where: { key: req.params.key } });
      const g = await guardLotBarcode(prisma, prevRow ? prevRow.value : null, value);
      if (!g.ok) {
        console.warn('PUT', req.params.key, 'REFUSED by lot-barcode guard:', g.error);
        return res.status(g.status).json({ ok: false, guard: true, error: g.error });
      }
    }

    // REC 7.4.10 Dried Abalone Transfer: crate numbers per job, assigned here. This first pass gives an early
    // refusal and the numbered value to validate; the authoritative pass re-runs inside the locked transaction below.
    const isCrateKey = req.params.key === crateGuard.KEY;
    const incomingValue = value;
    let crateRanges = {};
    if (isCrateKey) {
      const prevRow = await prisma.keyValue.findUnique({ where: { key: req.params.key } });
      const g = crateGuard.guardWrite(prevRow ? prevRow.value : null, value);
      if (!g.ok) {
        console.warn('PUT', req.params.key, 'REFUSED by crate-number guard:', g.error);
        return res.status(g.status).json({ ok: false, guard: true, error: g.error });
      }
      value = g.value;
    }

    // REC 7.4.6 Dry Stock Control: immutable stages, server-set stage numbers, server-computed sign-off rule.
    // Like the crate guard: an early pass to refuse and to validate the stamped value; the authoritative pass
    // re-runs inside the locked transaction below so two tablets cannot take the same stage number.
    const isStockKey = req.params.key === stockGuard.KEY;
    let stockCfg = {};
    if (isStockKey) {
      try {
        const d = await prisma.recordDefinition.findUnique({ where: { recordKey: 'dry-stock-control' }, select: { extraJson: true } });
        stockCfg = (d && d.extraJson) || {};
      } catch (e) { console.error('dry-stock-control definition read failed (defaults used)', e.message); }
      const prevRow = await prisma.keyValue.findUnique({ where: { key: req.params.key } });
      const g = stockGuard.guardWrite(prevRow ? prevRow.value : null, value, { user: req.get('x-user'), cfg: stockCfg });
      if (!g.ok) {
        console.warn('PUT', req.params.key, 'REFUSED by dry-stock guard:', g.error);
        return res.status(g.status).json({ ok: false, guard: true, error: g.error });
      }
      value = g.value;
    }

    // Layer 2: validate the submission against its record definition. Report-only unless
    // VALIDATE_WRITES=enforce, in which case a submitted-and-invalid entry is rejected 422.
    let violations = [];
    try {
      const verdict = await validateWrite(prisma, req.params.key, value);
      violations = verdict.violations;
      if (!verdict.ok) {
        console.warn('PUT', req.params.key, 'REJECTED —', violations.length, 'violation(s):', violations);
        return res.status(422).json({ ok: false, error: 'validation failed', violations });
      }
      if (violations.length) {
        console.warn('PUT', req.params.key, '— stored with', violations.length, 'validation warning(s):', violations);
      }
    } catch (e) {
      console.error('validateWrite threw (write allowed)', e);
    }

    // requiredWhen fields (e.g. REC 7.4.2: a comment is required when "> 5%" is recorded). The form blocks this
    // too; a 400 is a refusal the browser shows and does not retry.
    try {
      const why = await requiredWhenRefusal(prisma, req.params.key, value, async () => {
        const prevRow = await prisma.keyValue.findUnique({ where: { key: req.params.key } });
        return storedValue(prisma, req.params.key, prevRow);
      });
      if (why) {
        console.warn('PUT', req.params.key, 'REFUSED — required field missing:', why);
        return res.status(400).json({ ok: false, guard: true, error: why });
      }
    } catch (e) {
      console.error('requiredWhenRefusal threw (write allowed)', e);
    }

    const isDryKey = req.params.key === dryGuard.KEY;
    await prisma.$transaction(async (tx) => {
      // Two tablets submitting for the same job queue on this lock, so they cannot get the same crate / steam / stage numbers.
      if (isCrateKey || isStockKey || isDryKey) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${req.params.key}))`;
      if (entryLossGuard.isListKey(req.params.key)) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${req.params.key}))`;
      const prev = await tx.keyValue.findUnique({ where: { key: req.params.key } });
      const prevValue = await storedValue(tx, req.params.key, prev);
      const lossCheck = entryLossGuard.guardWrite(req.params.key, prevValue, value);
      if (!lossCheck.ok) {
        console.warn('PUT', req.params.key, 'REFUSED by entry-loss guard: would drop', lossCheck.lost.length, 'submitted entries', who(req), lossCheck.lost.slice(0, 20));
        throw Object.assign(new Error('entry-loss guard'), { guard: lossCheck });
      }
      if (isDryKey) {   // authoritative pass under the lock (the first pass above only gave an early refusal)
        const g = dryGuard.guardWrite(prevValue, clientValue);
        if (!g.ok) throw Object.assign(new Error('drying guard'), { guard: g });
        value = g.value;
      }
      if (isCrateKey) {
        const g = crateGuard.guardWrite(prevValue, incomingValue);
        if (!g.ok) throw Object.assign(new Error('crate guard'), { guard: g });
        value = g.value; crateRanges = g.ranges;
      }
      if (isStockKey) {
        const g = stockGuard.guardWrite(prevValue, incomingValue, { user: req.get('x-user'), cfg: stockCfg });
        if (!g.ok) throw Object.assign(new Error('dry-stock guard'), { guard: g });
        value = g.value;
      }
      await tx.keyValue.upsert({
        where: { key: req.params.key },
        create: { key: req.params.key, value },
        update: { value }
      });
      if (!prev || prev.value !== value) {
        await tx.keyValueHistory.create({ data: { ...who(req), key: req.params.key, action: 'set', before: prev ? prev.value : null, after: value } });
        await recordEntryHistory(tx, req.params.key, prev ? prev.value : null, value, who(req), 'set');
      }
      if (TABLES_AUTH) await syncSubmissionRows(tx, req.params.key, value, { incremental: true, inTx: true });   // atomic with the save
    }, { timeout: 30000, maxWait: 10000 });
    // Derived tables. The three generic projections (dates, links, submission rows) are independent, so they run in
    // parallel; unless SAVE_SYNC_BACKGROUND=0 they finish AFTER the reply, queued per record so two quick saves cannot
    // interleave (the saved list is already committed, and each sync re-reconciles the whole record, so a missed one
    // heals on the next save). The box / stock / governance projections feed lists the browser re-reads straight after
    // saving, so those still finish before the reply.
    const k = req.params.key, v = value;
    const safe = (name, fn) => fn().catch((e) => console.error(name + ' failed (write succeeded)', e));
    const generic = () => Promise.all([
      safe('syncSubmissionDates', () => syncSubmissionDates(prisma, k, v, { dateFields, recordKeys })),
      safe('syncRecordLinks', () => syncRecordLinks(prisma, k, v)),
      TABLES_AUTH ? null : safe('syncSubmissionRows', () => syncSubmissionRows(prisma, k, v, { incremental: true })),
    ]);
    if (SYNC_BACKGROUND) queueDerived(k, generic);
    await Promise.all([
      safe('syncStockLinks', () => syncStockLinks(prisma, k, v)),
      safe('syncLotBarcodes', () => syncLotBarcodes(prisma, k, v)),
      safe('syncClosedBoxes', () => syncClosedBoxes(prisma, k, v)),
      safe('syncBoxInspections', async () => { const r = await syncBoxInspections(prisma, k, v); if (r && r.skipped.length) console.warn('box inspections skipped:', r.skipped); }),
      isGovernanceKey(k) ? safe('syncGovernanceKey', () => syncGovernanceKey(prisma, k, v)) : null,
      // When a salting-oosw record is saved, backfill ooswKg into any dry-cooking entries for the same
      // job that still have it empty. This keeps the sub-table in sync via syncSubmissionRows so the
      // parity check stays clean even when OOSW is entered after the dry-cooking form is submitted.
      k === 'formrecord:salting-oosw' ? safe('backfillDryCookingOosw', async () => {
        let ooswEntries;
        try { ooswEntries = JSON.parse(v); } catch { return; }
        if (!Array.isArray(ooswEntries)) return;
        // Map jobNo (uppercased) -> numeric totalOoswKg from the most recent submitted entry
        const ooswByJob = new Map();
        for (const entry of ooswEntries) {
          if (!entry || entry.status === 'draft') continue;
          const vals = entry.values || entry;
          const jobNo = String(vals.jobNo || '').trim().toUpperCase();
          const kg = parseFloat(vals.totalOoswKg);
          if (jobNo && !Number.isNaN(kg)) ooswByJob.set(jobNo, kg);
        }
        if (!ooswByJob.size) return;
        const dcKey = 'formrecord:dry-cooking';
        const dcRow = await prisma.keyValue.findUnique({ where: { key: dcKey } });
        if (!dcRow) return;
        let dcEntries;
        try { dcEntries = JSON.parse(dcRow.value); } catch { return; }
        if (!Array.isArray(dcEntries)) return;
        let changed = 0;
        for (const entry of dcEntries) {
          if (!entry) continue;
          const vals = entry.values || entry;
          const jobNo = String(vals.jobNo || '').trim().toUpperCase();
          const kg = ooswByJob.get(jobNo);
          if (kg == null) continue;
          if (vals.ooswKg != null && vals.ooswKg !== '') continue; // already filled
          vals.ooswKg = kg;
          changed++;
        }
        if (!changed) return;
        const newValue = JSON.stringify(dcEntries);
        await prisma.keyValue.update({ where: { key: dcKey }, data: { value: newValue } });
        await syncSubmissionRows(prisma, dcKey, newValue, { incremental: true });
        console.log(`backfillDryCookingOosw: updated ooswKg on ${changed} dry-cooking entry/entries`);
      }) : null,
      // Permanent archive (MD/10_Archive-System.md): the entries named by the verification just logged, one file per job.
      // The page logs the verification BEFORE it stamps `verification` onto the entries, so at this moment the rows are
      // still "submitted" -- being named in the log is what makes them verified, and the log event is attached here.
      k.startsWith('verification_log:') ? safe('archiveOnVerify', async () => {
        const recordKey = k.slice('verification_log:'.length);
        if (!/^[a-z0-9][a-z0-9_-]*$/.test(recordKey)) return;
        let event = null;
        try { const log = JSON.parse(v); if (Array.isArray(log)) event = log[log.length - 1]; } catch { return; }
        const submissionIds = event && Array.isArray(event.entryIds) ? [...new Set(event.entryIds.filter((id) => id != null && id !== '').map(String))] : [];
        if (!submissionIds.length) return;
        let rows = [];
        try {
          rows = await prisma.$queryRawUnsafe(
            `SELECT id, status, "rawJson" FROM "sub_${recordKey.replace(/-/g, '_')}" WHERE id = ANY($1::text[])`,
            submissionIds,
          );
        } catch { return; }
        const { entryIds, ...verification } = event;
        const byJob = new Map();
        for (const r of rows) {
          if (r.status === 'draft') continue;   // a draft cannot be verified
          let parsed = {};
          try { parsed = JSON.parse(r.rawJson) || {}; } catch {}
          const entry = { ...parsed, id: r.id, status: 'verified', verification: parsed.verification || verification };
          const jobNo = jobNoOf(entry, recordKey);
          if (!byJob.has(jobNo)) byJob.set(jobNo, []);
          byJob.get(jobNo).push(entry);
        }
        for (const [jobNo, entries] of byJob) await maybeArchiveOnVerify(prisma, recordKey, entries, { jobNo });
      }) : null,
    ]);
    if (!SYNC_BACKGROUND) await generic();
    res.json({ ok: true, warnings: violations, crateRanges });
  } catch (e) {
    if (e && e.guard) return res.status(e.guard.status).json({ ok: false, guard: true, error: e.guard.error });
    console.error('PUT key failed', e);
    res.status(500).json({ ok: false });
  }
}
app.put('/api/storage/key/:key', handlePut);

// Per-submission save: merge ONE entry into the record's blob server-side, then run the exact same PUT pipeline
// (guards, validation, history, table sync). Two tablets saving different submissions no longer overwrite each
// other, and a request carries one entry instead of the whole history (so the 5 MB body limit stops mattering).
// Saves for a record are queued in-process so the read-merge-write cannot interleave.
const putQueues = new Map();
app.put('/api/submissions/:recordKey/:id', async (req, res) => {
  const recordKey = String(req.params.recordKey || '');
  const entry = req.body && req.body.entry;
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(recordKey) || !entry || typeof entry !== 'object' || entry.id !== req.params.id) {
    return res.status(400).json({ ok: false, error: 'bad request' });
  }
  const prefix = (req.body && req.body.prefix) === 'monitoring_log:' ? 'monitoring_log:' : 'formrecord:';
  const key = prefix + recordKey;
  const run = async () => {
    const prevRow = await prisma.keyValue.findUnique({ where: { key } });
    let arr = [];
    try { const sv = await storedValue(prisma, key, prevRow); arr = sv ? JSON.parse(sv) : []; } catch (e) { arr = []; }
    if (!Array.isArray(arr)) return { code: 500, body: { ok: false, error: 'stored value is not an array' } };
    const i = arr.findIndex((s) => s && s.id === entry.id);
    if (i >= 0) arr[i] = entry; else arr.push(entry);
    const out = { code: 200, body: null };
    const fakeRes = { status(c) { out.code = c; return this; }, json(b) { out.body = b; return this; } };
    await handlePut({ params: { key }, body: { value: JSON.stringify(arr) }, get: (h) => req.get(h) }, fakeRes);
    return out;
  };
  const prior = putQueues.get(key) || Promise.resolve();
  const task = prior.catch(() => {}).then(run);
  putQueues.set(key, task);
  try {
    const out = await task;
    res.status(out.code).json(out.body);
  } catch (e) {
    console.error('PUT submission failed', e);
    res.status(500).json({ ok: false });
  } finally {
    if (putQueues.get(key) === task) putQueues.delete(key);
  }
});

// Who the client says made the change -- recorded in KeyValueHistory, not verified (see auth note).
function who(req) {
  const clip = (v) => (v ? String(v).slice(0, 120) : null);
  return { actor: clip(req.get('x-user')), role: clip(req.get('x-role')) };
}

// Audit trail for one key, newest first.
app.get('/api/history/:key', async (req, res) => {
  try {
    const rows = await prisma.keyValueHistory.findMany({ where: { key: req.params.key }, orderBy: { at: 'desc' }, take: 200 });
    res.json({ ok: true, rows });
  } catch (e) {
    console.error('GET history failed', e);
    res.status(500).json({ ok: false });
  }
});

app.delete('/api/storage/key/:key', async (req, res) => {
  try {
    await prisma.$transaction(async (tx) => {
      const prev = await tx.keyValue.findUnique({ where: { key: req.params.key } });
      if (!prev) return;
      await tx.keyValueHistory.create({ data: { ...who(req), key: req.params.key, action: 'delete', before: prev.value, after: null } });
      await recordEntryHistory(tx, req.params.key, prev.value, '[]', who(req), 'delete');
      await tx.keyValue.delete({ where: { key: req.params.key } });
    });
    await prisma.submissionDateField.deleteMany({ where: { submissionKey: req.params.key } });
    // Clear submission + link rows (pass empty array → deletes everything for this record)
    try { await syncSubmissionRows(prisma, req.params.key, '[]'); } catch (_) {}
    try { await syncRecordLinks(prisma, req.params.key, '[]'); } catch (_) {}
    try { await syncStockLinks(prisma, req.params.key, '[]'); } catch (_) {}
    try { await syncClosedBoxes(prisma, req.params.key, '[]'); } catch (_) {}
    if (isGovernanceKey(req.params.key)) {
      try { await syncGovernanceKey(prisma, req.params.key, null); } catch (_) {}
    }
    res.json({ ok: true });
  } catch (e) {
    console.error('DELETE key failed', e);
    res.status(500).json({ ok: false });
  }
});

app.get('/api/storage/prefix/:prefix', async (req, res) => {
  try {
    const rows = await prisma.keyValue.findMany({
      where: { key: { startsWith: req.params.prefix } }
    });
    const out = {};
    for (const row of rows) out[row.key] = row.value;
    res.json(out);
  } catch (e) {
    console.error('GET prefix failed', e);
    res.status(500).json({});
  }
});

// Distinct recent values of one field in a record, most recent first -- backs the job-number
// search-select so a user can pick from what's actually been received instead of typing blind.
app.get('/api/values/:recordKey/:field', async (req, res) => {
  try {
    const { recordKey, field } = req.params;
    const seen = new Map(); // value -> most recent timestamp seen for it
    for (const prefix of ['formrecord:', 'monitoring_log:']) {
      const row = await prisma.keyValue.findUnique({ where: { key: prefix + recordKey } });
      if (!row) continue;
      let entries;
      try { entries = JSON.parse(row.value); } catch { continue; }
      if (!Array.isArray(entries)) continue;
      for (const entry of entries) {
        const values = entry.values || entry;
        const v = values[field];
        if (!v) continue;
        const stamp = entry.submittedAt || entry.updatedAt || entry.createdAt || 0;
        if (!seen.has(v) || stamp > seen.get(v)) seen.set(v, stamp);
      }
    }
    const sorted = [...seen.entries()].sort((a, b) => b[1] - a[1]).map(([v]) => v).slice(0, 200);
    res.json(sorted);
  } catch (e) {
    console.error('GET values failed', e);
    res.status(500).json([]);
  }
});

// Last recorded value of a roster column for a physical item, across one or more records -- e.g. a
// grading collection bin's final weight on the latest earlier grading log, which becomes that bin's
// start weight on the next job. Rows match on `match`=`value`; entries are ordered by their own
// `dateField` (falling back to save time) and only those dated on/before `before` are considered.
//   GET /api/roster-last/:column?sources=a,b&match=binCode&value=8g-10g-1&dateField=gradingDate&before=2026-09-25&excludeId=...
app.get('/api/roster-last/:column', async (req, res) => {
  try {
    const column = req.params.column;
    const sources = String(req.query.sources || '').split(',').map(s => s.trim()).filter(Boolean);
    const match = String(req.query.match || '');
    const needle = String(req.query.value || '').trim().toUpperCase();
    const dateField = req.query.dateField ? String(req.query.dateField) : null;
    const before = req.query.before ? String(req.query.before) : null;
    const excludeId = req.query.excludeId ? String(req.query.excludeId) : null;
    if (!sources.length || !match || !needle) return res.json(null);
    let best = null;
    for (const recordKey of sources) {
      for (const prefix of ['formrecord:', 'monitoring_log:']) {
        const row = await prisma.keyValue.findUnique({ where: { key: prefix + recordKey } });
        if (!row) continue;
        let entries;
        try { entries = JSON.parse(row.value); } catch { continue; }
        if (!Array.isArray(entries)) continue;
        for (const entry of entries) {
          if (excludeId && entry.id === excludeId) continue;
          const values = entry.values || entry;
          const date = dateField ? String(values[dateField] || '') : '';
          if (before && date && date > before) continue;
          const stamp = entry.submittedAt || entry.updatedAt || entry.createdAt || 0;
          const rows = Array.isArray(entry.roster) ? entry.roster : [];
          // Last matching row within the entry wins (the bin's most recent use in that job).
          let hit = null;
          for (const r of rows) {
            if (String((r || {})[match] || '').trim().toUpperCase() !== needle) continue;
            const v = String(r[column] == null ? '' : r[column]).trim();
            if (v) hit = v;
          }
          if (hit == null) continue;
          if (!best || date > best.date || (date === best.date && stamp > best.stamp)) {
            best = {
              date, stamp, value: hit, recordKey,
              jobNumber: values.jobNumber || values.jobNo || '',
              status: entry.status || 'submitted'
            };
          }
        }
      }
    }
    if (!best) return res.json(null);
    res.json({ value: best.value, recordKey: best.recordKey, jobNumber: best.jobNumber, date: best.date, status: best.status });
  } catch (e) {
    console.error('GET roster-last failed', e);
    res.status(500).json(null);
  }
});

// Latest value of :column for EVERY group at once, e.g. each size grade's current bin number:
//   GET /api/roster-last-by-group/binNo?sources=a,b&match=sizeGrade&dateField=gradingDate&before=...&excludeId=...
// -> { "8g-10g": { value: "3", date, jobNumber, status }, ... }. Same "latest" rule as roster-last.
app.get('/api/roster-last-by-group/:column', async (req, res) => {
  try {
    const column = req.params.column;
    const sources = String(req.query.sources || '').split(',').map(s => s.trim()).filter(Boolean);
    const match = String(req.query.match || '');
    const dateField = req.query.dateField ? String(req.query.dateField) : null;
    const before = req.query.before ? String(req.query.before) : null;
    const excludeId = req.query.excludeId ? String(req.query.excludeId) : null;
    if (!sources.length || !match) return res.json({});
    const best = {};
    for (const recordKey of sources) {
      for (const prefix of ['formrecord:', 'monitoring_log:']) {
        const row = await prisma.keyValue.findUnique({ where: { key: prefix + recordKey } });
        if (!row) continue;
        let entries;
        try { entries = JSON.parse(row.value); } catch { continue; }
        if (!Array.isArray(entries)) continue;
        for (const entry of entries) {
          if (excludeId && entry.id === excludeId) continue;
          const values = entry.values || entry;
          const date = dateField ? String(values[dateField] || '') : '';
          if (before && date && date > before) continue;
          const stamp = entry.submittedAt || entry.updatedAt || entry.createdAt || 0;
          const hits = {};
          for (const r of (Array.isArray(entry.roster) ? entry.roster : [])) {
            const g = String((r || {})[match] || '').trim();
            const v = String(r[column] == null ? '' : r[column]).trim();
            if (g && v) hits[g] = v;
          }
          for (const [g, value] of Object.entries(hits)) {
            const b = best[g];
            if (!b || date > b.date || (date === b.date && stamp > b.stamp)) {
              best[g] = { date, stamp, value, jobNumber: values.jobNumber || values.jobNo || '', status: entry.status || 'submitted' };
            }
          }
        }
      }
    }
    res.json(best);
  } catch (e) {
    console.error('GET roster-last-by-group failed', e);
    res.status(500).json({});
  }
});

// Finds the most recent entry in a record whose field matches value, for cross-record autofill
// (e.g. selecting a job number on one record pulls in details already captured on another).
// Checks both storage prefixes since callers don't know which one a given record uses.
app.get('/api/lookup/:recordKey/:field/:value', async (req, res) => {
  try {
    const { recordKey, field, value } = req.params;
    const needle = value.trim().toUpperCase();
    const excludeId = req.query.excludeId ? String(req.query.excludeId) : null;
    let best = null;
    // Sum of each numeric top-level field across every OTHER submitted entry that matches this
    // job (e.g. total kg already cooked in earlier dry-cooking batches for the same job number).
    // Excludes drafts (not yet committed) and excludeId (the record currently being edited),
    // so a form re-checking its own in-progress total doesn't double-count itself.
    const matchValueSums = {};
    const matchNumericOk = {};
    let matchRosterSum = 0;
    const matchGroupSums = {};
    const matchGroupLegacy = {};
    for (const prefix of ['formrecord:', 'monitoring_log:']) {
      const row = await prisma.keyValue.findUnique({ where: { key: prefix + recordKey } });
      if (!row) continue;
      let entries;
      try { entries = JSON.parse(row.value); } catch { continue; }
      if (!Array.isArray(entries)) continue;
      for (const entry of entries) {
        const values = { ...(entry.values || entry) };
        // Roster-based records (e.g. Abalone Receiving's baskets) keep their real weight/count
        // data as per-row roster entries, not a top-level value. Expose per-column totals under
        // a namespaced `__rosterSums` key so a caller that wants "total whole weight received
        // for this job" can read it explicitly -- never as bare top-level fields, which a
        // fillMap could silently pick up. Two columns can't be told apart by value alone
        // (basketNr 1,2,3 sums to 6 just as validly as wholeWeight does), so leaving these
        // namespaced keeps the guess out of the autofill namespace.
        if (Array.isArray(entry.roster) && entry.roster.length) {
          // Strict numeric test (not parseFloat): parseFloat('100-150g') is 100, so a size-range
          // column would otherwise produce a bogus total. A column is dropped the moment any
          // non-empty cell fails to be a clean number.
          const sums = {};
          const numericCol = {};
          for (const row of entry.roster) {
            for (const [k, v] of Object.entries(row || {})) {
              const text = String(v == null ? '' : v).trim();
              if (!text || numericCol[k] === false) continue;
              if (/^-?\d+(\.\d+)?$/.test(text)) {
                numericCol[k] = true;
                sums[k] = (sums[k] || 0) + parseFloat(text);
              } else {
                numericCol[k] = false;
                delete sums[k];
              }
            }
          }
          const rosterSums = {};
          for (const [k, sum] of Object.entries(sums)) {
            if (numericCol[k]) rosterSums[k] = String(sum);
          }
          if (Object.keys(rosterSums).length) values.__rosterSums = rosterSums;
          // Distinct text values per roster column, e.g. the size ranges actually received on
          // this job. Downstream forms use it to narrow their own size-range picker to what the
          // job contains, so a grader can't pick a size that was never received. Capped so a
          // free-text column (comments) can't turn into a thousand-entry payload -- over the cap
          // the column is dropped, and the client falls back to the full preset list.
          const distinct = {};
          for (const row of entry.roster) {
            for (const [k, v] of Object.entries(row || {})) {
              const text = String(v == null ? '' : v).trim();
              if (!text) continue;
              (distinct[k] = distinct[k] || new Set()).add(text);
            }
          }
          const options = {};
          for (const [k, set] of Object.entries(distinct)) {
            if (set.size <= 50) options[k] = [...set];
          }
          values.__rosterOptions = options;
          // Per-group subtotals: for each text column with <=50 distinct values, sum every clean
          // numeric column within each group. Lets a downstream form ask "whole weight received
          // for size range 100-150g on this job" without re-fetching the whole roster.
          const groupSums = {};
          for (const [gk, gset] of Object.entries(distinct)) {
            if (gset.size > 50) continue;
            for (const r of entry.roster) {
              const gval = String((r || {})[gk] == null ? '' : r[gk]).trim();
              if (!gval) continue;
              for (const [nk, nv] of Object.entries(r || {})) {
                const ntext = String(nv == null ? '' : nv).trim();
                if (!ntext || !/^-?\d+(\.\d+)?$/.test(ntext)) continue;
                const bucket = (groupSums[gk] = groupSums[gk] || {});
                const cell = (bucket[gval] = bucket[gval] || {});
                cell[nk] = (cell[nk] || 0) + parseFloat(ntext);
              }
            }
          }
          if (Object.keys(groupSums).length) values.__rosterGroupSums = groupSums;
        }
        if (String(values[field] || '').trim().toUpperCase() !== needle) continue;
        // Drafts are matched on purpose: a job number is created on Abalone Receiving at the start
        // of a shift and downstream records legitimately start before it's finished. But a value
        // read off an unfinished record is PROVISIONAL -- intake weight in particular keeps rising
        // as baskets are weighed -- so say which it is rather than handing back a number that looks
        // final. `__` prefixed so it can't collide with a real field key.
        values.__status = entry.status || 'submitted';
        values.__updatedAt = entry.updatedAt || entry.submittedAt || entry.createdAt || null;
        const stamp = entry.submittedAt || entry.updatedAt || entry.createdAt || 0;
        if (!best || stamp > best.stamp) best = { stamp, values };

        if (entry.status === 'submitted' && entry.id !== excludeId && req.query.rosterCol && Array.isArray(entry.roster)) {
          // Sum of one roster column over the matching rows (e.g. kg of pots that were cooked),
          // optionally only rows whose filterCol is one of the comma-separated filterIn values.
          const fc = String(req.query.filterCol || '');
          const fin = String(req.query.filterIn || '').split(',').filter(Boolean);
          for (const row of entry.roster) {
            if (!row) continue;
            if (fc && fin.indexOf(String(row[fc] == null ? '' : row[fc])) === -1) continue;
            const n = parseFloat(row[req.query.rosterCol]);
            if (!Number.isNaN(n)) matchRosterSum += n;
          }
          // groupCol: the same roster-column total split per value of that column (REC 7.4.0: kg per
          // process, Blanching vs Cooking). Rows whose legacyCol flag is set (migrated entries with no
          // blanching values) are also totalled apart, so a caller can leave them out of a comparison.
          const gc = String(req.query.groupCol || '');
          const lc = String(req.query.legacyCol || '');
          if (gc) {
            for (const row of entry.roster) {
              if (!row) continue;
              const n = parseFloat(row[req.query.rosterCol]);
              if (Number.isNaN(n)) continue;
              const g = String(row[gc] == null ? '' : row[gc]);
              matchGroupSums[g] = (matchGroupSums[g] || 0) + n;
              if (lc && /^(yes|true|1)$/i.test(String(row[lc] == null ? '' : row[lc]).trim())) {
                matchGroupLegacy[g] = (matchGroupLegacy[g] || 0) + n;
              }
            }
          }
        }
        if (entry.status === 'submitted' && entry.id !== excludeId) {
          const rawValues = entry.values || entry;
          for (const [k, v] of Object.entries(rawValues)) {
            if (k.startsWith('__')) continue;
            const text = String(v == null ? '' : v).trim();
            if (!text || matchNumericOk[k] === false) continue;
            if (/^-?\d+(\.\d+)?$/.test(text)) {
              matchNumericOk[k] = true;
              matchValueSums[k] = (matchValueSums[k] || 0) + parseFloat(text);
            } else {
              matchNumericOk[k] = false;
              delete matchValueSums[k];
            }
          }
        }
      }
    }
    if (best && req.query.rosterCol) best.values.__matchRosterSum = String(matchRosterSum);
    if (best && req.query.rosterCol && req.query.groupCol) {
      best.values.__matchRosterGroupSums = matchGroupSums;
      best.values.__matchRosterGroupLegacy = matchGroupLegacy;
    }
    if (best && Object.keys(matchValueSums).length) {
      best.values.__matchValueSums = {};
      for (const [k, sum] of Object.entries(matchValueSums)) {
        if (matchNumericOk[k]) best.values.__matchValueSums[k] = String(sum);
      }
    }
    res.json(best ? best.values : null);
  } catch (e) {
    console.error('GET lookup failed', e);
    res.status(500).json(null);
  }
});

// REC 7.4.2 Dry Monitoring autofill: what the rest of the system already knows about a job, read from the
// relational projections (submitted entries only, drafts ignored). Keyed by source record so the form's
// `fromRecord.source` picks its own answer.
//   'dry-cooking'    -> latest REC 7.4.0 Cooking-card date (Blanching cards never count) + the entries it came from
//   'drying-process' -> current trolley count = the latest submitted REC 7.4.1 entry that has one
app.get('/api/dry-monitoring/job-facts/:jobNo', async (req, res) => {
  const jobNo = String(req.params.jobNo || '').trim();
  const out = { 'dry-cooking': null, 'drying-process': null, 'drying-entry-date': null, 'drying-location': null,
    'drying-room-date': null,
    'dry-cooked-weight': null, 'dried-transfer-weight': null, 'receiving-weight': null,
    'oosw-pct': null, 'cooked-weight-pct': null };
  if (!jobNo) return res.json(out);
  try {
    const cook = await prisma.$queryRawUnsafe(
      `SELECT DISTINCT "submissionId", to_char(COALESCE("recordDate", "submittedAt"::date), 'YYYY-MM-DD') AS d FROM "dry_cooking_pot"
       WHERE UPPER("jobNo") = UPPER($1) AND "process" = 'Cooking'
         AND COALESCE("recordDate", "submittedAt") IS NOT NULL
         AND COALESCE("status", 'submitted') <> 'draft'`, jobNo);
    if (cook.length) {
      const dates = [...new Set(cook.map((r) => r.d))].sort();
      const latest = dates[dates.length - 1];
      out['dry-cooking'] = { value: latest, ids: cook.filter((r) => r.d === latest).map((r) => r.submissionId), dates,
        ...(dates.length > 1 ? { note: `Cooked on ${dates.length} dates, latest used` } : {}) };
    }
  } catch (e) { console.error('job-facts cooking failed', e.message); }
  try {
    const dry = await prisma.$queryRawUnsafe(
      `SELECT "id", "noOfTrolleys" FROM "sub_drying_process"
       WHERE UPPER("jobNo") = UPPER($1) AND "noOfTrolleys" IS NOT NULL AND COALESCE("status", 'submitted') <> 'draft'
       ORDER BY "entryDate" DESC NULLS LAST LIMIT 1`, jobNo);
    if (dry.length) {
      const counts = await prisma.$queryRawUnsafe(
        `SELECT DISTINCT "noOfTrolleys" FROM "sub_drying_process"
         WHERE UPPER("jobNo") = UPPER($1) AND "noOfTrolleys" IS NOT NULL AND COALESCE("status", 'submitted') <> 'draft'`, jobNo);
      out['drying-process'] = { value: String(dry[0].noOfTrolleys), ids: [dry[0].id],
        ...(counts.length > 1 ? { note: 'Trolleys changed during the job, latest used' } : {}) };
    }
  } catch (e) { console.error('job-facts trolleys failed', e.message); }
  // REC 7.4.2 Entry date + Dry room area come from REC 7.4.1 (submitted entries only):
  //   'drying-entry-date' -> the day the job's first REC 7.4.1 entry was made (facility time zone)
  //   'drying-location'   -> the room of the job's latest movement marked Done (a reversed movement is blank, so it never counts)
  try {
    const ents = await prisma.$queryRawUnsafe(
      `SELECT "id", to_char(dry_local_date(COALESCE("entryDate", "submittedAt"::date::timestamp)), 'YYYY-MM-DD') AS d, "entryDate",
              "movedIntoDryRoom", "dateIntoDryRoomAt", "movedIntoDryContainer", "dateIntoDryContainerAt",
              "movedIntoGradingRoom", "dateIntoGradingRoomAt"
       FROM "sub_drying_process"
       WHERE UPPER("jobNo") = UPPER($1) AND COALESCE("status", 'submitted') <> 'draft'
       ORDER BY COALESCE("entryDate", "submittedAt"::date::timestamp) ASC NULLS LAST`, jobNo);
    const first = ents.find((r) => r.d);
    if (first) out['drying-entry-date'] = { value: first.d, ids: [first.id] };
    const MOVES = [['movedIntoDryRoom', 'dateIntoDryRoomAt', 'Main dry room'], ['movedIntoDryContainer', 'dateIntoDryContainerAt', 'Dry container'], ['movedIntoGradingRoom', 'dateIntoGradingRoomAt', 'Grading room']];
    let best = null;
    for (const r of ents) for (const [flag, at, area] of MOVES) {
      if (r[flag] !== true) continue;
      const t = new Date(r[at] || r.entryDate || 0).getTime();
      if (!best || t >= best.t) best = { t, area, id: r.id };
    }
    if (best) out['drying-location'] = { value: best.area, ids: [best.id] };
    // 'drying-room-date' → YYYY-MM-DD of the first recorded dry-room movement (for REC 7.4.6 dateIn)
    const drm = ents.find(r => r['movedIntoDryRoom'] === true && r['dateIntoDryRoomAt']);
    if (drm) {
      const d = new Date(drm['dateIntoDryRoomAt']);
      if (!isNaN(d)) {
        const pad = n => String(n).padStart(2, '0');
        out['drying-room-date'] = { value: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, ids: [drm.id], note: 'From REC 7.4.1' };
      }
    }
  } catch (e) { console.error('job-facts drying entry failed', e.message); }
  // REC 7.4.6 Dry Stock Control autofill (submitted entries only, drafts ignored):
  //   'dry-cooked-weight'      -> total cooked weight = v_dry_job_weights.cooked_kg (Cooking cards only; the one existing
  //                               calculation, not a second copy) + the REC 7.4.0 entries it came from
  //   'dried-transfer-weight'  -> sum of totalDriedWeight over the job's submitted REC 7.4.10 transfers
  //   'receiving-weight'       -> whole weight from REC 7.1.2 (job_info view)
  try {
    const w = await prisma.$queryRawUnsafe(`SELECT cooked_kg FROM "v_dry_job_weights" WHERE UPPER(job_no) = UPPER($1)`, jobNo);
    if (w.length && w[0].cooked_kg != null) {
      const pots = await prisma.$queryRawUnsafe(
        `SELECT "submissionId", COUNT(*)::int AS n FROM "dry_cooking_pot"
         WHERE UPPER("jobNo") = UPPER($1) AND "process" = 'Cooking' AND "status" = 'submitted' GROUP BY "submissionId"`, jobNo);
      const n = pots.reduce((a, r) => a + r.n, 0);
      out['dry-cooked-weight'] = { value: String(Math.round(Number(w[0].cooked_kg) * 1000) / 1000), ids: pots.map((r) => r.submissionId),
        note: `From REC 7.4.0, ${n} cooking pot${n === 1 ? '' : 's'}` };
    }
  } catch (e) { console.error('job-facts cooked weight failed', e.message); }
  try {
    const tr = await prisma.$queryRaw`SELECT "id", "totalDriedWeight" FROM "sub_dried_abalone_transfer" WHERE UPPER("jobNo") = UPPER(${jobNo}) AND "totalDriedWeight" IS NOT NULL AND COALESCE("status", 'submitted') <> 'draft'`;
    if (tr.length) {
      const sum = tr.reduce((a, r) => a + Number(r.totalDriedWeight), 0);
      out['dried-transfer-weight'] = { value: String(Math.round(sum * 1000) / 1000), ids: tr.map((r) => r.id),
        note: `From REC 7.4.10, ${tr.length} transfer${tr.length === 1 ? '' : 's'}` };
    }
  } catch (e) { console.error('job-facts dried transfer failed', e.message); }
  try {
    const rc = await prisma.$queryRawUnsafe(`SELECT "intakeWeight", "receivingId" FROM "job_info" WHERE UPPER("jobNo") = UPPER($1)`, jobNo);
    if (rc.length && rc[0].intakeWeight != null) out['receiving-weight'] = { value: String(rc[0].intakeWeight), ids: [rc[0].receivingId], note: 'From REC 7.1.2 receiving' };
  } catch (e) { console.error('job-facts receiving weight failed', e.message); }
  // REC 7.4.10 summary table: OOSW and cooked weight as a % of the whole (receiving) weight, one decimal.
  //   'oosw-pct'          -> v_dry_job_weights.oosw_kg   / REC 7.1.2 whole weight
  //   'cooked-weight-pct' -> v_dry_job_weights.cooked_kg / REC 7.1.2 whole weight
  try {
    const whole = out['receiving-weight'] ? Number(out['receiving-weight'].value) : NaN;
    if (whole > 0) {
      const w = await prisma.$queryRawUnsafe(`SELECT oosw_kg, cooked_kg FROM "v_dry_job_weights" WHERE UPPER(job_no) = UPPER($1)`, jobNo);
      const pct = (kg) => String(Math.round((Number(kg) / whole) * 1000) / 10);
      if (w.length && w[0].oosw_kg != null) out['oosw-pct'] = { value: pct(w[0].oosw_kg), note: 'REC 7.1.5 OOSW weight / REC 7.1.2 whole weight' };
      if (w.length && w[0].cooked_kg != null) out['cooked-weight-pct'] = { value: pct(w[0].cooked_kg), note: 'REC 7.4.0 cooked weight / REC 7.1.2 whole weight' };
    }
  } catch (e) { console.error('job-facts weight percentages failed', e.message); }
  res.json(out);
});

// Read-only view over the extracted date fields, for reporting/audits.
app.get('/api/dates', async (req, res) => {
  try {
    const { recordClass, from, to, recordKey } = req.query;
    const where = {};
    if (recordClass) where.recordClass = recordClass;
    if (recordKey) where.recordKey = recordKey;
    if (from || to) {
      where.dateValue = {};
      if (from) where.dateValue.gte = new Date(from);
      if (to) where.dateValue.lte = new Date(to);
    }
    const rows = await prisma.submissionDateField.findMany({ where, orderBy: { dateValue: 'desc' } });
    res.json(rows);
  } catch (e) {
    console.error('GET dates failed', e);
    res.status(500).json([]);
  }
});

// Relational batch trace: every record touchpoint for one batch/job/lot number, plus the
// one-up/one-down genealogy (batches consumed INTO this one, and produced FROM it). Mirrors the
// client-side prefix scan in public/lib/traceability.js but runs it in Postgres so a recall query
// does not depend on the querying device having synced. Keys are
// 'batch_link:<encodeURIComponent(batch)>:<record>:<submission>' -- match that encoding exactly.
const subTable = (recordKey) => 'sub_' + String(recordKey).replace(/-/g, '_');

// Mutates `records` (trace rows: {record_key, submission_id, ...}) in place, adding
// `status`: 'draft' | 'submitted' | 'verified'. Reads the per-record sub_<key> projection
// (dual-written by syncSubmissionRows) rather than the KeyValue blob so this is one indexed
// query per distinct record, not a full-array parse per record.
async function attachSubmissionStatus(records) {
  const byKey = new Map();
  for (const r of records) {
    if (!r.record_key || !r.submission_id) continue;
    if (!byKey.has(r.record_key)) byKey.set(r.record_key, new Set());
    byKey.get(r.record_key).add(r.submission_id);
  }
  await Promise.all([...byKey.entries()].map(async ([recordKey, idSet]) => {
    const ids = [...idSet];
    let rows;
    try {
      rows = await prisma.$queryRawUnsafe(
        `SELECT id, status, "rawJson" FROM "${subTable(recordKey)}" WHERE id = ANY($1::text[])`,
        ids,
      );
    } catch (e) {
      return; // table may not exist for this record yet -- leave status unset
    }
    const byId = new Map();
    for (const row of rows) {
      let verified = false;
      if (row.rawJson) {
        try { verified = !!JSON.parse(row.rawJson).verification; } catch (e) { /* ignore */ }
      }
      byId.set(row.id, verified ? 'verified' : (row.status === 'draft' ? 'draft' : 'submitted'));
    }
    for (const r of records) {
      if (r.record_key === recordKey && byId.has(r.submission_id)) r.status = byId.get(r.submission_id);
    }
  }));
}

// REC 7.4.0 Dry Cooking: attach each pot (process, pot no., record date, kg, salt/sugar/vinegar
// batch numbers) from the dry_cooking_pot view so the trace shows "Pot 2 - Cooking - 120 kg".
async function attachDryCookingPots(records) {
  const ids = [...new Set(records.filter(r => r.record_key === 'dry-cooking' && r.submission_id).map(r => r.submission_id))];
  if (!ids.length) return;
  let rows;
  try {
    rows = await prisma.$queryRawUnsafe(
      `SELECT "submissionId", "rowNo", "potNo", "process", "recordDate", "abaloneKg", "blanchBatchNumber", "saltBatchNumber", "sugarBatchNumber", "vinegarBatchNumber",
              "blanchTempC", to_char("blanchTime", 'HH24:MI') AS "blanchTime", "saltKg", "sugarKg", "vinegarKg"
       FROM "dry_cooking_pot" WHERE "submissionId" = ANY($1::text[]) ORDER BY "submissionId", "rowNo"`, ids);
  } catch (e) { return; }
  for (const r of records) {
    if (r.record_key !== 'dry-cooking') continue;
    r.pots = rows.filter(x => x.submissionId === r.submission_id).map(x => ({
      // slides: seqNo is the slide order; potNo counts Cooking slides only (null for Blanching)
      rowNo: x.rowNo, seqNo: x.rowNo, potNo: x.potNo, process: x.process, abaloneKg: x.abaloneKg,
      cookingDate: x.recordDate ? new Date(x.recordDate).toISOString().slice(0, 10) : null,
      blanchTempC: x.blanchTempC, blanchTime: x.blanchTime,
      batches: { blanch: x.blanchBatchNumber, salt: x.saltBatchNumber, sugar: x.sugarBatchNumber, vinegar: x.vinegarBatchNumber },
      additionsKg: { salt: x.saltKg, sugar: x.sugarKg, vinegar: x.vinegarKg },
    }));
  }
}

// REC 7.4.5: closed boxes still waiting for a submitted inspection (logic in src/box-inspection.js).
app.get('/api/closed-box/awaiting', async (req, res) => {
  try { res.json({ ok: true, boxes: await awaitingBoxes(prisma) }); }
  catch (e) { console.error('GET awaiting boxes failed', e); res.status(500).json({ ok: false }); }
});

// Mock recall: every box / bin a job's stock went into (logic in src/recall-boxes.js). Read-only.
app.get('/api/recall/job/:job/boxes', async (req, res) => {
  const job = String(req.params.job || '').trim();
  if (!job) return res.status(400).json({ ok: false, error: 'job number required' });
  try {
    res.json({ ok: true, generatedAt: new Date().toISOString(), ...(await boxesForJob(prisma, job)) });
  } catch (e) {
    console.error('GET recall boxes failed', e);
    res.status(500).json({ ok: false });
  }
});

// REC 7.4.4: the whole grading / boxing traceability report in one read-only call (src/box-report.js).
app.get('/api/report/boxes', async (req, res) => {
  try { res.json({ ok: true, generatedAt: new Date().toISOString(), ...(await boxReport(prisma)) }); }
  catch (e) { console.error('GET box report failed', e); res.status(500).json({ ok: false }); }
});

app.get('/api/trace/:batch', async (req, res) => {
  const batch = String(req.params.batch || '').trim();
  try {
    const [directRaw, reverseRaw] = await Promise.all([
      // Rows filed under this batch's own prefix: its own record touchpoints, and links where
      // THIS batch is an ingredient/sub-batch of some other batch.
      prisma.keyValue.findMany({ where: { key: { startsWith: 'batch_link:' + encodeURIComponent(batch) + ':' } } }),
      // Rows filed under OTHER batches that name this one as their linked_batch -- i.e. batches
      // that fed into, or were split out of, this one. LIKE scan over the index; fine at this
      // scale (index rows are small and number in the thousands, not millions).
      prisma.keyValue.findMany({ where: { key: { startsWith: 'batch_link:' }, value: { contains: '"linked_batch":"' + batch + '"' } } }),
    ]);
    const parse = (list) => {
      const out = [];
      for (const row of list) {
        try { const v = JSON.parse(row.value); if (v && typeof v === 'object') out.push(v); }
        catch { /* skip unparseable index row */ }
      }
      return out;
    };
    const direct = parse(directRaw);
    const reverse = parse(reverseRaw).filter(r => r.linked_batch === batch); // contains-match can over-match

    // `rel` on a row is the relationship of that row's batch_no to its linked_batch.
    const inputs = new Set(), outputs = new Set();
    for (const r of direct) {
      if (!r.linked_batch || r.linked_batch === batch) continue;
      // queried batch -> linked_batch: consumed-into means linked_batch is downstream (an output)
      (r.rel === 'output' ? inputs : outputs).add(r.linked_batch);
    }
    for (const r of reverse) {
      if (!r.batch_no || r.batch_no === batch) continue;
      // other batch -> queried batch: consumed-into means the other batch is upstream (an input)
      (r.rel === 'output' ? outputs : inputs).add(r.batch_no);
    }

    const records = direct.concat(reverse).sort((a, b) => {
      const da = a.occurred_on || '', db = b.occurred_on || '';
      if (da && db && da !== db) return da < db ? -1 : 1;
      return (a.updated_at || '') < (b.updated_at || '') ? -1 : 1;
    });
    await attachSubmissionStatus(records);
    await attachDryCookingPots(records);
    res.json({ batch, records, inputs: [...inputs], outputs: [...outputs] });
  } catch (e) {
    console.error('GET trace failed', e);
    res.status(500).json({ batch, records: [], inputs: [], outputs: [] });
  }
});

// The record's definition, assembled back into the engine config object it used to declare
// inline. form-record.js / monitoring-log.js call this on load instead of holding the config.
// Source of truth is the RecordDefinition tables (seeded by scripts/seed-definitions.mjs);
// fidelity is gated by scripts/verify-definitions.mjs.
app.get('/api/record-def/:recordKey', async (req, res) => {
  try {
    const out = await assembleRecordConfig(prisma, req.params.recordKey);
    if (!out) return res.status(404).json({ ok: false, error: 'no definition for ' + req.params.recordKey });
    res.set('Cache-Control', 'no-cache');
    res.json(out);
  } catch (e) {
    console.error('GET record-def failed', e);
    res.status(500).json({ ok: false });
  }
});

// POST /api/master-index-audit
// Body: { recordId, docNo, docName, action, field, oldValue, newValue, reason, changedBy }
app.post('/api/master-index-audit', async (req, res) => {
  const { recordId, docNo, docName, action, field, oldValue, newValue, reason, changedBy } = req.body || {};
  if (!recordId || !action || !reason) {
    return res.status(400).json({ ok: false, error: 'recordId, action and reason are required' });
  }
  const allowed = ['yn_change', 'archived', 'restored'];
  if (!allowed.includes(action)) {
    return res.status(400).json({ ok: false, error: 'invalid action' });
  }
  try {
    await prisma.masterIndexAuditLog.create({
      data: { recordId, docNo: docNo || null, docName: docName || null, action, field: field || null,
              oldValue: oldValue || null, newValue: newValue || null, reason, changedBy: changedBy || null }
    });
    res.json({ ok: true });
  } catch (e) {
    console.error('POST /api/master-index-audit failed', e);
    res.status(500).json({ ok: false });
  }
});

// GET /api/master-index-audit?limit=100&recordId=<id>
app.get('/api/master-index-audit', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit || '200', 10), 500);
  const where = req.query.recordId ? { recordId: req.query.recordId } : {};
  try {
    const rows = await prisma.masterIndexAuditLog.findMany({
      where, orderBy: { changedAt: 'desc' }, take: limit
    });
    res.json(rows);
  } catch (e) {
    console.error('GET /api/master-index-audit failed', e);
    res.status(500).json({ ok: false });
  }
});

// Cross-record link query: every record that mentions this value (job number, batch code, AG
// code, lot number, person name, ...). Optionally filter by linkField to scope to one join-key
// type. This is the relational replacement for traceability.js's prefix scan.
app.get('/api/links/:value', async (req, res) => {
  try {
    const linkValue = String(req.params.value || '').trim().toUpperCase();
    if (!linkValue) return res.json([]);
    const where = { linkValue };
    if (req.query.field) where.linkField = req.query.field;
    const rows = await prisma.recordLink.findMany({ where, orderBy: { createdAt: 'desc' } });
    res.json(rows);
  } catch (e) {
    console.error('GET links failed', e);
    res.status(500).json([]);
  }
});

// REC 7.4.1: an administrator reverses a wrongly answered Yes (reason + name required). The movement goes back
// to an open question; every reversal is also kept as a row in dry_process_movement_audit.
app.post('/api/drying-process/reverse-movement', async (req, res) => {
  try {
    const role = String(req.get('x-role') || '').toUpperCase();
    if (!['ADMINISTRATOR', 'QA_MANAGER'].includes(role)) return res.status(403).json({ ok: false, error: 'Only an administrator or the QA manager can reverse a movement.' });
    const b = req.body || {};
    const key = dryGuard.KEY;
    const prev = await prisma.keyValue.findUnique({ where: { key } });
    const r = dryGuard.reverseMovement(prev ? prev.value : '[]', { jobNo: b.jobNo, movement: b.movement, reason: b.reason, name: b.name });
    if (!r.ok) return res.status(r.status).json({ ok: false, error: r.error });
    await prisma.$transaction(async (tx) => {
      await tx.keyValue.update({ where: { key }, data: { value: r.value } });
      await tx.keyValueHistory.create({ data: { ...who(req), key, action: 'set', before: prev.value, after: r.value } });
      await recordEntryHistory(tx, key, prev.value, r.value, who(req), 'reverse-movement');
      await tx.$executeRawUnsafe(
        'INSERT INTO "dry_process_movement_audit" ("job_no","movement","entry_id","old_stamp","reversed_by","reason") VALUES ($1,$2,$3,$4,$5,$6)',
        r.audit.jobNo, r.audit.movement, r.audit.entryId, r.audit.oldStamp ? new Date(r.audit.oldStamp) : null, r.audit.reversedBy, r.audit.reason);
    });
    try { await syncSubmissionRows(prisma, key, r.value); } catch (e) { console.error('syncSubmissionRows failed (reversal saved)', e); }
    res.json({ ok: true, audit: r.audit });
  } catch (e) {
    console.error('reverse-movement failed', e);
    res.status(500).json({ ok: false });
  }
});

// ---- Supersede / unsupersede a drying-process entry (admin/QS gate) -----------------------
// POST /api/submissions/drying-process/:id/supersede   { supersededById, reason }
// POST /api/submissions/drying-process/:id/unsupersede
// GET  /api/submissions/drying-process/superseded-ids
// ----------------------------------------------------------------------------------------------------
app.get('/api/submissions/drying-process/superseded-ids', async (req, res) => {
  try {
    const rows = await prisma.$queryRawUnsafe(
      `SELECT "id" FROM "sub_drying_process" WHERE "supersededBy" IS NOT NULL`
    );
    res.json({ ok: true, ids: rows.map((r) => r.id) });
  } catch (e) {
    console.error('superseded-ids failed', e);
    res.status(500).json({ ok: false });
  }
});

app.post('/api/submissions/drying-process/:id/supersede', async (req, res) => {
  try {
    const role = String(req.get('x-role') || '').toUpperCase();
    if (!['ADMINISTRATOR', 'QUALITY_SUPERVISOR'].includes(role))
      return res.status(403).json({ ok: false, error: 'Only an administrator or quality supervisor can supersede an entry.' });
    const id = String(req.params.id || '').trim();
    const { supersededById, reason } = req.body || {};
    if (!supersededById || !reason || String(reason).trim().length < 10)
      return res.status(400).json({ ok: false, error: 'supersededById and a reason (≥10 chars) are required.' });
    const user = String(req.get('x-user') || '').trim() || null;

    const [entry, replacer] = await Promise.all([
      prisma.$queryRawUnsafe(`SELECT "id","jobNo","status","supersededBy","entryDate" FROM "sub_drying_process" WHERE "id" = $1`, id),
      prisma.$queryRawUnsafe(`SELECT "id","jobNo","status","entryDate" FROM "sub_drying_process" WHERE "id" = $1`, String(supersededById)),
    ]);
    if (!entry.length) return res.status(404).json({ ok: false, error: 'Entry not found.' });
    if (!replacer.length) return res.status(404).json({ ok: false, error: 'Replacing entry not found.' });
    if (entry[0].supersededBy) return res.status(400).json({ ok: false, error: 'Entry is already superseded.' });
    if (String(entry[0].jobNo || '').toUpperCase() !== String(replacer[0].jobNo || '').toUpperCase())
      return res.status(400).json({ ok: false, error: 'Both entries must belong to the same job.' });
    if (id === String(supersededById))
      return res.status(400).json({ ok: false, error: 'An entry cannot supersede itself.' });
    if (COALESCE_STATUS(replacer[0].status) === 'draft')
      return res.status(400).json({ ok: false, error: 'The replacing entry must be submitted (not a draft).' });
    if (replacer[0].entryDate && entry[0].entryDate && new Date(replacer[0].entryDate) < new Date(entry[0].entryDate))
      return res.status(400).json({ ok: false, error: 'The replacing entry must be the same date or newer than the superseded entry.' });

    await prisma.$executeRawUnsafe(
      `UPDATE "sub_drying_process" SET "supersededBy" = $1, "supersededAt" = NOW(), "supersededByUser" = $2, "supersedeReason" = $3 WHERE "id" = $4`,
      String(supersededById), user, String(reason).trim(), id
    );
    res.json({ ok: true });
  } catch (e) {
    console.error('supersede failed', e);
    res.status(500).json({ ok: false });
  }
});

function COALESCE_STATUS(s) { return s === 'draft' ? 'draft' : 'submitted'; }

app.post('/api/submissions/drying-process/:id/unsupersede', async (req, res) => {
  try {
    const role = String(req.get('x-role') || '').toUpperCase();
    if (!['ADMINISTRATOR', 'QUALITY_SUPERVISOR'].includes(role))
      return res.status(403).json({ ok: false, error: 'Only an administrator or quality supervisor can unsupersede an entry.' });
    const id = String(req.params.id || '').trim();
    const entry = await prisma.$queryRawUnsafe(`SELECT "id","supersededBy" FROM "sub_drying_process" WHERE "id" = $1`, id);
    if (!entry.length) return res.status(404).json({ ok: false, error: 'Entry not found.' });
    if (!entry[0].supersededBy) return res.status(400).json({ ok: false, error: 'Entry is not superseded.' });
    await prisma.$executeRawUnsafe(
      `UPDATE "sub_drying_process" SET "supersededBy" = NULL, "supersededAt" = NULL, "supersededByUser" = NULL, "supersedeReason" = NULL WHERE "id" = $1`,
      id
    );
    res.json({ ok: true });
  } catch (e) {
    console.error('unsupersede failed', e);
    res.status(500).json({ ok: false });
  }
});

// REC 7.4.2 photos on problem answers (src/submission-images.js)
require('./submission-images').mount(app, prisma);
require('./nc-log').mount(app, prisma); // Non-Conformance Log
require('./barcode-trace').mount(app, prisma); // barcode lifecycle: link / scan / split / history
require('./field-specs').mount(app, prisma, assembleRecordConfig); // field specifications (limits, gates, auto-NC)
require('./fsms-calendar').mount(app, prisma); // FSMS annual calendar
require('./micro-testing').mount(app, prisma); // Micro Testing Record

// ---- Seam Test Runs -----------------------------------------------------------------------
// POST /api/seam-test-runs   — save one calculator submission
// GET  /api/seam-test-runs   — list recent runs (query: ?limit=100&jobNo=xxx)
// ----------------------------------------------------------------------------------------------------
app.post('/api/seam-test-runs', async (req, res) => {
  try {
    const b = req.body || {};
    const required = ['seamLength','seamThickness','bodyHook','coverHook','plateEnd','plateBody'];
    for (const f of required) {
      if (b[f] == null || b[f] === '') return res.status(400).json({ ok: false, error: `Missing field: ${f}` });
    }
    const SL = parseFloat(b.seamLength), ST = parseFloat(b.seamThickness),
          BH = parseFloat(b.bodyHook),   CH = parseFloat(b.coverHook),
          Te = parseFloat(b.plateEnd),   Tb = parseFloat(b.plateBody);
    if ([SL, ST, BH, CH, Te, Tb].some(Number.isNaN))
      return res.status(400).json({ ok: false, error: 'All measurements must be numbers.' });

    const denom = SL - (2.2 * Te) - (1.1 * Tb);
    const overlap    = Math.round((BH + CH + 1.1 * Te - SL) * 1000) / 1000;
    const overlapPct = denom !== 0 ? Math.round((100 * overlap / denom) * 10) / 10 : null;
    const bhButting  = denom !== 0 ? Math.round((100 * (BH - 1.1 * Tb) / denom) * 10) / 10 : null;
    const freeSpace  = Math.round((ST - 3 * Te - 2 * Tb) * 1000) / 1000;

    const passOverlap    = overlap >= 1;
    const passOverlapPct = overlapPct != null && overlapPct >= 45;
    const passBhButting  = bhButting  != null && bhButting  >= 70;
    const passFreeSpace  = freeSpace >= 0.03 && freeSpace <= 0.19;
    const allPass        = passOverlap && passOverlapPct && passBhButting && passFreeSpace;

    const run = await prisma.$queryRawUnsafe(
      `INSERT INTO seam_test_run
        (operator,job_no,can_size,seamer_no,end_type,notes,
         seam_length,seam_thickness,body_hook,cover_hook,plate_end,plate_body,
         overlap,overlap_pct,bh_butting,free_space,
         pass_overlap,pass_overlap_pct,pass_bh_butting,pass_free_space,all_pass)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
       RETURNING id, recorded_at`,
      b.operator || null, b.jobNo || null, b.canSize || null, b.seamerNo || null,
      b.endType || null, b.notes || null,
      SL, ST, BH, CH, Te, Tb,
      overlap, overlapPct, bhButting, freeSpace,
      passOverlap, passOverlapPct, passBhButting, passFreeSpace, allPass
    );
    res.json({ ok: true, id: run[0].id, allPass, overlap, overlapPct, bhButting, freeSpace });
  } catch (e) {
    console.error('POST seam-test-runs failed', e);
    res.status(500).json({ ok: false, error: e.message });
  }
});

app.get('/api/seam-test-runs', async (req, res) => {
  try {
    const limit  = Math.min(parseInt(req.query.limit  || '100', 10), 5000);
    const jobNo  = req.query.jobNo  || null;
    const where  = jobNo ? `WHERE job_no = $2` : '';
    const params = jobNo ? [limit, jobNo] : [limit];
    const rows   = await prisma.$queryRawUnsafe(
      `SELECT id,recorded_at,operator,job_no,can_size,seamer_no,end_type,notes,
              seam_length,seam_thickness,body_hook,cover_hook,plate_end,plate_body,
              overlap,overlap_pct,bh_butting,free_space,
              pass_overlap,pass_overlap_pct,pass_bh_butting,pass_free_space,all_pass
       FROM seam_test_run ${where} ORDER BY recorded_at DESC LIMIT $1`, ...params);
    res.json({ ok: true, rows });
  } catch (e) {
    console.error('GET seam-test-runs failed', e);
    res.status(500).json({ ok: false, error: e.message });
  }
});

// ProductData: GET /api/product-data  →  all products (for dropdowns)
// ProductData: GET /api/product-data/:code  →  single product specs by agCode
app.get('/api/product-data', async (req, res) => {
  try {
    const rows = await prisma.productData.findMany({ orderBy: { agCode: 'asc' } });
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.get('/api/product-data/:code', async (req, res) => {
  try {
    const row = await prisma.productData.findUnique({ where: { agCode: req.params.code } });
    if (!row) return res.status(404).json({ error: 'Not found' });
    res.json(row);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// GET /api/template-history/:recordKey
// Returns KeyValueHistory rows for the record_template:<recordKey> key, newest first.
app.get('/api/template-history/:recordKey', async (req, res) => {
  const key = 'record_template:' + req.params.recordKey;
  try {
    const rows = await prisma.keyValueHistory.findMany({
      where: { key },
      orderBy: { at: 'desc' },
      take: 50,
      select: { id: true, action: true, after: true, actor: true, role: true, at: true }
    });
    const out = rows.map(r => {
      let meta = {};
      try { meta = r.after ? JSON.parse(r.after) : {}; } catch (_) {}
      return {
        id: r.id,
        action: r.action,
        savedAt: meta.savedAt || null,
        savedBy: meta.savedBy || r.actor || null,
        reason: meta.reason || null,
        after: r.after || null,
        at: r.at
      };
    });
    res.json(out);
  } catch (e) {
    console.error('GET /api/template-history failed', e);
    res.status(500).json({ ok: false });
  }
});

app.get('/api/health', (req, res) => res.json({ ok: true }));

// ── Verification overdue count ─────────────────────────────────────────────
// Returns { overdue: N } — unverified groups older than 48 hours.
// Optional ?role=ROLE_KEY filters to only records this role is assigned to verify.
app.get('/api/verification/count-overdue', async (req, res) => {
  const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000);
  const roleKey = (req.query.role || '').trim().toUpperCase();

  try {
    // 1. Discover sub_* tables that have ALL three required columns.
    const tableRows = await prisma.$queryRaw`
      SELECT table_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name LIKE 'sub\\_%'
        AND column_name IN ('submission_group_id', 'record_type', 'submission_date')
      GROUP BY table_name
      HAVING COUNT(DISTINCT column_name) = 3
    `;
    const tables = tableRows.map(r => r.table_name);
    if (tables.length === 0) return res.json({ overdue: 0 });

    // 2. If a role was supplied, find which recordKeys that role verifies.
    //    VerifierAssignment.role stores the role constant (e.g. 'QA_MANAGER').
    //    When no assignments exist for this role, fall back to allowing all tables.
    let allowedRecordKeys = null; // null = no filter
    if (roleKey) {
      const assignments = await prisma.verifierAssignment.findMany({ where: { role: roleKey } });
      if (assignments.length > 0) {
        // Also pull base/default assignments (records with no custom override) —
        // if this role is in the default set, it covers all unassigned records.
        const defaultRoles = ['QUALITY_SUPERVISOR', 'QA_MANAGER', 'PRODUCTION_MANAGER', 'SHIFT_MANAGER'];
        const isDefault = defaultRoles.includes(roleKey);
        if (!isDefault) {
          // Only the explicitly assigned records
          allowedRecordKeys = new Set(assignments.map(a => a.recordKey));
        }
        // If isDefault — role covers everything, leave allowedRecordKeys = null
      } else {
        // No custom assignments; check if this role is in the default verifier set
        const defaultRoles = ['QUALITY_SUPERVISOR', 'QA_MANAGER', 'PRODUCTION_MANAGER', 'SHIFT_MANAGER'];
        if (!defaultRoles.includes(roleKey)) {
          // Role has no verifier responsibilities — never blocked
          return res.json({ overdue: 0 });
        }
        // Default verifier role — covers all tables
      }
    }

    // 3. Build UNION of all qualifying sub_* tables, filtered by allowed recordKeys.
    const unionParts = [];
    for (const tbl of tables) {
      // Each sub_* table stores record_type matching the recordKey
      if (allowedRecordKeys) {
        // We can't filter by record_type server-side without knowing the value;
        // include the table and filter in the outer WHERE using record_type column.
        unionParts.push(
          `SELECT record_type, submission_group_id, submission_date FROM "${tbl}" WHERE submission_group_id IS NOT NULL`
        );
      } else {
        unionParts.push(
          `SELECT record_type, submission_group_id, submission_date FROM "${tbl}" WHERE submission_group_id IS NOT NULL`
        );
      }
    }

    const cutoffIso = cutoff.toISOString();
    const allowedList = allowedRecordKeys ? [...allowedRecordKeys].map(k => `'${k.replace(/'/g, "''")}'`).join(',') : null;
    const recordFilter = allowedList ? `AND s.record_type IN (${allowedList})` : '';

    const sql = `
      SELECT COUNT(*) AS n
      FROM (
        SELECT DISTINCT s.record_type, s.submission_group_id
        FROM (
          SELECT record_type, submission_group_id, submission_date
          FROM (${unionParts.join(' UNION ALL ')}) all_subs
          WHERE submission_date < '${cutoffIso}'
        ) s
        LEFT JOIN submissions_group_verification v
          ON v.record_type = s.record_type AND v.submission_group_id = s.submission_group_id
        WHERE v.id IS NULL ${recordFilter}
      ) unverified
    `;

    const rows = await prisma.$queryRawUnsafe(sql);
    const overdue = Number(rows[0]?.n ?? 0);
    res.json({ overdue });
  } catch (err) {
    console.error('[count-overdue] error:', err.message);
    res.status(500).json({ error: 'Server error' });
  }
});

// ── Block override audit log ───────────────────────────────────────────────
// Called by verification-block.js ONLY after passkey is validated client-side.
// Returns 500 on any failure — client refuses to unblock if this call fails.
app.post('/api/audit/block-override', async (req, res) => {
  const { userName, userRole, reason, overdueCount, passkeyIdentity } = req.body || {};

  if (!reason || reason.trim().length < 20) {
    return res.status(400).json({ error: 'Reason must be at least 20 characters.' });
  }

  try {
    await prisma.blockOverrideAudit.create({
      data: {
        userName:        userName        || 'Unknown',
        userRole:        userRole        || 'Unknown',
        passkeyIdentity: passkeyIdentity || userName || 'Unknown',
        reason:          reason.trim(),
        overdueCount:    overdueCount    || 0,
        overriddenAt:    new Date(),
        ipAddress:       req.ip || req.headers['x-forwarded-for'] || null,
        userAgent:       req.headers['user-agent'] || null,
      },
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('[block-override-audit] DB write failed:', err.message);
    res.status(500).json({ error: 'Audit log write failed.' });
  }
});

require('./certRevisions').mount(app, prisma); // certification version-update tracking
require('./refs')(app, prisma); // document cross-reference registry
require('./passkeys')(app, prisma); // admin-managed signature passkeys
require('./access-control')(app, prisma); // admin-managed page access control per role
require('./device-enroll')(app, prisma, API_KEY); // passkey -> access key for a new device
require('./delete-submission')(app, prisma); // double-signoff submission deletion
require('./submission-read')(app, prisma);    // read API over the sub_* tables
mountEntryHistory(app, prisma);                 // per-entry audit trail read API

// ── Daily verification summary email (called externally via cron) ──────────
const { runDailyVerificationSummary } = require('./jobs/daily-verification-summary');
app.post('/api/verification/daily-summary', async (req, res) => {
  const auth = req.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token || token !== process.env.API_KEY) return res.status(401).json({ error: 'Unauthorized' });
  try {
    const result = await runDailyVerificationSummary(prisma);
    res.json({ ok: true, ...result });
  } catch (e) {
    console.error('[daily-summary] failed:', e.message);
    res.status(500).json({ ok: false, error: e.message });
  }
});

// ── Hourly background job: 48-hr unverified record email alerts ────────────
const { runUnverifiedAlert } = require('./jobs/unverified-alert');
runUnverifiedAlert(prisma).catch((e) => console.error('[unverified-alert] startup run failed:', e.message));
setInterval(() => {
  runUnverifiedAlert(prisma).catch((e) => console.error('[unverified-alert] interval run failed:', e.message));
}, 60 * 60 * 1000);

// --- Handover routes (production & quality handover reports → Neon) ---
function sanitiseHandover(raw) {
  const now = Date.now();
  return {
    id:          raw.id,
    page:        raw.page        || null,
    pageLabel:   raw.pageLabel   || null,
    date:        raw.date        || null,
    shift:       raw.shift       || null,
    ownerName:   raw.ownerName   || null,
    status:      raw.status      || 'draft',
    updatedAt:   BigInt(raw.updatedAt  || now),
    submittedAt: raw.submittedAt ? BigInt(raw.submittedAt) : null,
    receivedAt:  BigInt(now),
    payload:     JSON.stringify(raw.payload || {}),
  };
}

app.post('/api/handovers', async (req, res) => {
  try {
    const body = req.body;
    if (!body || typeof body.id !== 'string' || !body.id) {
      return res.status(400).json({ error: 'Missing required field: id' });
    }
    const data = sanitiseHandover(body);
    const record = await prisma.handoverRecord.upsert({
      where: { id: data.id },
      update: data,
      create: data,
    });
    res.json({ ok: true, id: record.id, receivedAt: Number(record.receivedAt) });
  } catch (err) {
    console.error('POST /api/handovers error', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/handovers/export', async (req, res) => {
  try {
    const ExcelJS = require('exceljs');
    const rows = await prisma.handoverRecord.findMany({
      orderBy: [{ date: 'desc' }, { shift: 'asc' }],
    });
    if (!rows.length) return res.status(404).json({ error: 'No records to export' });

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Handovers');
    worksheet.columns = [
      { header: 'Date',      key: 'date',      width: 12 },
      { header: 'Shift',     key: 'shift',     width: 10 },
      { header: 'Page',      key: 'page',      width: 15 },
      { header: 'Manager',   key: 'ownerName', width: 20 },
      { header: 'Status',    key: 'status',    width: 12 },
      { header: 'Updated',   key: 'updatedAt', width: 20 },
      { header: 'Submitted', key: 'submittedAt', width: 20 },
    ];
    rows.forEach(row => {
      worksheet.addRow({
        date:        row.date,
        shift:       row.shift,
        page:        row.page,
        ownerName:   row.ownerName,
        status:      row.status,
        updatedAt:   new Date(Number(row.updatedAt)).toLocaleString(),
        submittedAt: row.submittedAt ? new Date(Number(row.submittedAt)).toLocaleString() : 'N/A',
      });
    });
    worksheet.getRow(1).font = { bold: true };
    worksheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD3D3D3' } };

    const buffer = await workbook.xlsx.writeBuffer();
    const today = new Date().toISOString().split('T')[0];
    res.writeHead(200, {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="handovers_${today}.xlsx"`,
    });
    res.end(buffer);
  } catch (err) {
    console.error('GET /api/handovers/export error', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/handovers', async (req, res) => {
  try {
    const { page } = req.query;
    const where = page ? { page } : {};
    const rows = await prisma.handoverRecord.findMany({
      where,
      orderBy: [{ date: 'desc' }, { shift: 'asc' }],
      select: {
        id: true, page: true, pageLabel: true, date: true, shift: true,
        ownerName: true, status: true, updatedAt: true, submittedAt: true, receivedAt: true,
      },
    });
    const records = rows.map(r => ({
      ...r,
      updatedAt:   Number(r.updatedAt),
      submittedAt: r.submittedAt !== null ? Number(r.submittedAt) : null,
      receivedAt:  Number(r.receivedAt),
    }));
    res.json({ records });
  } catch (err) {
    console.error('GET /api/handovers error', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/handovers/:id', async (req, res) => {
  try {
    const row = await prisma.handoverRecord.findUnique({ where: { id: req.params.id } });
    if (!row) return res.status(404).json({ error: 'Record not found' });
    res.json({
      id:          row.id,
      page:        row.page,
      pageLabel:   row.pageLabel,
      date:        row.date,
      shift:       row.shift,
      ownerName:   row.ownerName,
      status:      row.status,
      updatedAt:   Number(row.updatedAt),
      submittedAt: row.submittedAt !== null ? Number(row.submittedAt) : null,
      receivedAt:  Number(row.receivedAt),
      payload:     JSON.parse(row.payload || '{}'),
    });
  } catch (err) {
    console.error('GET /api/handovers/:id error', err);
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`facility-api listening on ${PORT}, ${dateFields.size} known date fields loaded`
    + ` — write validation ${VALIDATE_ENFORCE ? 'ENFORCED (422 on invalid)' : 'report-only'}`);
});
