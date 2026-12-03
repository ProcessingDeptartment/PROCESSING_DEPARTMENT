// REC 7.4.0 Dry Cooking, 2026-12-03: clear the cooking date on the 6 bulk-imported entries (DPR01180-01182,
// 3DP00197-00199). The 9 Oct batch 2 upload put each job's receiving date in as its cooking date; the real date
// is not on record anywhere, so it is left blank (decided by Michaela Cook). Each entry gets an amendment, the
// same shape form-record.js writes, and goes back to the verification queue as an app amendment does. The save
// goes through the app's own PUT route (a private local copy of the API), so history and the sub_* tables update.
//
//   node --env-file=.env scripts/clear-bulk-cooking-dates.mjs [--dry-run]

import path from 'path';
import http from 'http';
import crypto from 'crypto';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { PrismaClient } from '@prisma/client';

const KEY = 'formrecord:dry-cooking';
const IDS = ['sub_1791471600006_bulk6', 'sub_1791532800008_b2n8', 'sub_1791532800009_b2n9', 'sub_1791532800010_b2n10',
  'sub_1791532800011_b2n11', 'sub_1791532800012_b2n12'];
const REASON = 'Cooking date was the receiving date, entered as a stand-in by the 9 Oct 2026 bulk upload; the real '
  + 'cooking date is not on record, so it is left blank. (Pot row process set to Cooking on 3 Dec 2026 restore of the '
  + '12 Oct 2026 lost entries.)';
const dryRun = process.argv.includes('--dry-run');
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const prisma = new PrismaClient();

function plan(list) {
  const now = Date.now();
  const changed = [];
  const out = list.map((e) => {
    if (!e || !IDS.includes(e.id) || e.source !== 'bulk-import' || !(e.values || {}).cookingDate) return e;
    const was = e.values.cookingDate;
    changed.push(`${e.values.jobNo}: ${was} -> blank`);
    return {
      ...e,
      values: { ...e.values, cookingDate: '' },
      history: [...(e.history || []), { ts: now, previousValues: e.values, previousRoster: e.roster }],
      amendments: [...(e.amendments || []), {
        ts: now, amendedBy: 'Michaela Cook', amendedByTitle: 'Administrator', amendedBySignature: 'Confirmed',
        reason: REASON, changes: [`Cooking date: ${was} → (blank)`],
        previousValues: e.values, previousRoster: e.roster, previousCompletedBy: e.completedBy,
        previousVerification: e.verification || null, clearedVerification: !!e.verification,
      }],
      verification: undefined,
      updatedAt: now,
    };
  }).map((e) => { if (e && 'verification' in e && e.verification === undefined) { const { verification, ...rest } = e; return rest; } return e; });
  return { out, changed };
}

const live = JSON.parse((await prisma.keyValue.findUnique({ where: { key: KEY } })).value);
const first = plan(live);
console.log(first.changed.length ? first.changed.join('\n') : 'nothing to change');
if (dryRun || !first.changed.length) { await prisma.$disconnect(); process.exit(0); }

const freePort = () => new Promise((res) => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const port = await freePort(), apiKey = crypto.randomBytes(24).toString('hex');
const BOOT = "const p=require.resolve('./src/jobs/unverified-alert');require.cache[p]={id:p,filename:p,loaded:true,exports:{runUnverifiedAlert:async()=>{}}};require('./src/index.js');";
const api = spawn(process.execPath, ['-e', BOOT], { cwd: ROOT, env: { ...process.env, PORT: String(port), API_KEY: apiKey, SAVE_SYNC_BACKGROUND: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; api.stdout.on('data', (d) => { log += d; }); api.stderr.on('data', (d) => { log += d; });
const call = (method, p, body) => new Promise((res) => {
  const data = body ? JSON.stringify(body) : null;
  const r = http.request({ host: '127.0.0.1', port, path: p, method, timeout: 120000, headers: { authorization: 'Bearer ' + apiKey, 'content-type': 'application/json',
    'x-user': 'Michaela Cook (clear bulk-upload cooking dates)', 'x-role': 'ADMINISTRATOR', ...(data ? { 'content-length': Buffer.byteLength(data) } : {}) } }, (x) => {
    let b = ''; x.on('data', (d) => { b += d; }); x.on('end', () => res({ status: x.statusCode, body: b }));
  });
  r.on('error', (e) => res({ status: 0, body: String(e) })); r.on('timeout', () => { r.destroy(); res({ status: 0, body: 'timeout' }); });
  if (data) r.write(data); r.end();
});
let up = false;
for (let i = 0; i < 90 && !up; i++) { up = (await call('GET', '/api/health')).status === 200; if (!up) await new Promise((r) => setTimeout(r, 1000)); }
if (!up) { console.error('local API did not start:\n' + log.slice(-1500)); api.kill(); process.exit(1); }

const again = plan(JSON.parse((await prisma.keyValue.findUnique({ where: { key: KEY } })).value));   // re-read right before saving
const r = await call('PUT', '/api/storage/key/' + encodeURIComponent(KEY), { value: JSON.stringify(again.out) });
api.kill();
console.log(r.status === 200 ? `cleared ${again.changed.length} cooking date(s)` : `FAILED ${r.status}: ${r.body}\n${log.slice(-1500)}`);
await prisma.$disconnect();
process.exit(r.status === 200 ? 0 : 1);
