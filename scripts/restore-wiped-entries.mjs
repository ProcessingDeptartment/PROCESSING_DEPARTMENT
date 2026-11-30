// Put back submitted entries that a whole-list save wiped (2026-11-24 14:18 UTC: one tablet's stale list removed
// 24 Dry Monitoring checks). Takes the list as it was just BEFORE that save from KeyValueHistory, and adds back every
// entry that is not in the live list now -- nothing in the live list is changed or removed. The save goes through
// the app's own PUT route (a private local copy of the API), so history, links and the sub_* table update as normal.
//
//   node scripts/restore-wiped-entries.mjs --key monitoring_log:dry-monitoring --history-id 37 [--dry-run]

import path from 'path';
import http from 'http';
import crypto from 'crypto';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { PrismaClient } from '@prisma/client';

const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i !== -1 ? args[i + 1] : null; };
const key = opt('--key'), historyId = Number(opt('--history-id')), dryRun = args.includes('--dry-run');
if (!key || !historyId) { console.error('usage: --key <storage key> --history-id <KeyValueHistory id> [--dry-run]'); process.exit(1); }
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const prisma = new PrismaClient();
const ev = await prisma.keyValueHistory.findUnique({ where: { id: historyId } });
if (!ev || ev.key !== key) { console.error('history row ' + historyId + ' is not for ' + key); process.exit(1); }
const before = JSON.parse(ev.before), after = JSON.parse(ev.after);
const keptBySave = new Set(after.map((e) => e && e.id));
const wiped = before.filter((e) => e && e.id && e.status !== 'draft' && !keptBySave.has(e.id));

// Anything deleted on purpose since then (delete-submission) must stay deleted.
const deliberate = new Set();
for (const r of await prisma.keyValueHistory.findMany({ where: { key, action: 'delete-submission', at: { gt: ev.at } }, select: { before: true, after: true } })) {
  const a = new Set((JSON.parse(r.after || '[]') || []).map((e) => e && e.id));
  for (const e of JSON.parse(r.before || '[]') || []) if (e && e.id && !a.has(e.id)) deliberate.add(e.id);
}

async function plan() {
  const row = await prisma.keyValue.findUnique({ where: { key } });
  const live = JSON.parse(row ? row.value : '[]');
  const liveIds = new Set(live.map((e) => e && e.id));
  const add = wiped.filter((e) => !liveIds.has(e.id) && !deliberate.has(e.id));
  const merged = [...live, ...add].sort((a, b) => (a.createdAt || a.submittedAt || 0) - (b.createdAt || b.submittedAt || 0));
  return { live, add, merged };
}

const { live, add } = await plan();
console.log(`${key}: wiped by history #${historyId} (${ev.at.toISOString()}, ${ev.actor || '?'}): ${wiped.length}; live now: ${live.length}; to restore: ${add.length}` + (deliberate.size ? `; deliberately deleted since (kept out): ${deliberate.size}` : ''));
for (const e of add) console.log('  + ' + e.id + '  ' + ((e.values || {}).jobNo || '') + '  ' + new Date(e.submittedAt || e.createdAt).toISOString().slice(0, 16) + '  ' + ((e.completedBy || {}).by || ''));
if (dryRun || !add.length) { await prisma.$disconnect(); process.exit(0); }

// Private API copy (same pattern as archive-pdfs.mjs), derived-table sync finished before the reply.
const freePort = () => new Promise((res) => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const port = await freePort(), apiKey = crypto.randomBytes(24).toString('hex');
const BOOT = "const p=require.resolve('./src/jobs/unverified-alert');require.cache[p]={id:p,filename:p,loaded:true,exports:{runUnverifiedAlert:async()=>{}}};require('./src/index.js');";
const api = spawn(process.execPath, ['-e', BOOT], { cwd: ROOT, env: { ...process.env, PORT: String(port), API_KEY: apiKey, SAVE_SYNC_BACKGROUND: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; api.stdout.on('data', (d) => { log += d; }); api.stderr.on('data', (d) => { log += d; });
const call = (method, p, body) => new Promise((res) => {
  const data = body ? JSON.stringify(body) : null;
  const r = http.request({ host: '127.0.0.1', port, path: p, method, timeout: 120000, headers: { authorization: 'Bearer ' + apiKey, 'content-type': 'application/json',
    'x-user': 'Restore of 2026-11-24 wipe (history #' + historyId + ')', 'x-role': 'ADMINISTRATOR', ...(data ? { 'content-length': Buffer.byteLength(data) } : {}) } }, (x) => {
    let b = ''; x.on('data', (d) => { b += d; }); x.on('end', () => res({ status: x.statusCode, body: b }));
  });
  r.on('error', (e) => res({ status: 0, body: String(e) })); r.on('timeout', () => { r.destroy(); res({ status: 0, body: 'timeout' }); });
  if (data) r.write(data); r.end();
});
let up = false;
for (let i = 0; i < 90 && !up; i++) { up = (await call('GET', '/api/health')).status === 200; if (!up) await new Promise((r) => setTimeout(r, 1000)); }
if (!up) { console.error('local API did not start:\n' + log.slice(-1500)); api.kill(); process.exit(1); }

const { merged, add: add2 } = await plan();   // re-read right before saving
const r = await call('PUT', '/api/storage/key/' + encodeURIComponent(key), { value: JSON.stringify(merged) });
api.kill();
console.log(r.status === 200 ? `restored ${add2.length} entr${add2.length === 1 ? 'y' : 'ies'}; ${key} now holds ${merged.length}` : `FAILED ${r.status}: ${r.body}\n${log.slice(-1500)}`);
await prisma.$disconnect();
process.exit(r.status === 200 ? 0 : 1);
