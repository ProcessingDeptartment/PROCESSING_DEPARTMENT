// src/jobs/awaiting-scan.js
// Server-side mirror of the scan in public/pages/awaiting-verification.html, so the emailed
// summary lists exactly what that page lists: every submitted, not-yet-verified entry under any
// `formrecord:` or `monitoring_log:` key in the shared store, across ALL record types.
//
// (The old email queried a hardcoded list of 7 sub_* tables and only rows with a
// submissionGroupId, so every other record type -- and any entry without a group id -- was missed.)
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const PREFIXES = ['formrecord:', 'monitoring_log:'];

// Same rule as isAwaiting() on the page.
function isAwaiting(entry) {
  if (!entry || typeof entry !== 'object') return false;
  const submitted = entry.status == null || entry.status === 'submitted';
  return submitted && !entry.verification;
}
function whenOf(entry) { return entry.submittedAt || entry.updatedAt || entry.createdAt || null; }

// recordKey -> { name, docNo } from public/lib/master-index-data.js (a browser file; evaluated in a sandbox).
let INDEX = null;
function recordIndex() {
  if (INDEX) return INDEX;
  INDEX = {};
  try {
    const src = fs.readFileSync(path.join(__dirname, '..', '..', 'public', 'lib', 'master-index-data.js'), 'utf8');
    const sandbox = { window: {} };
    vm.runInNewContext(src, sandbox, { timeout: 2000 });
    for (const row of (sandbox.window.MasterIndexData && sandbox.window.MasterIndexData.rows) || []) {
      if (row.recordKey) INDEX[row.recordKey] = { name: row.name, docNo: row.docNo };
    }
  } catch (e) {
    console.warn('[awaiting-scan] master index unavailable:', e.message);
  }
  return INDEX;
}

function readable(recordKey) {
  return String(recordKey).replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

// Returns [{ recordKey, name, docNo, count, oldest: Date|null }], oldest first.
async function scanAwaiting(prisma) {
  const rows = await prisma.keyValue.findMany({
    where: { OR: PREFIXES.map((p) => ({ key: { startsWith: p } })) },
    select: { key: true, value: true },
  });
  const index = recordIndex();
  const byKey = new Map();
  for (const { key, value } of rows) {
    const prefix = PREFIXES.find((p) => key.startsWith(p));
    const recordKey = key.slice(prefix.length).replace(/__.*$/, '').split(':')[0];
    if (!recordKey) continue;
    let list;
    try { list = JSON.parse(value); } catch (e) { continue; }
    list = Array.isArray(list) ? list : [list];
    for (const entry of list) {
      if (!isAwaiting(entry)) continue;
      let g = byKey.get(recordKey);
      if (!g) {
        const meta = index[recordKey] || {};
        g = { recordKey, name: meta.name || readable(recordKey), docNo: meta.docNo || '', count: 0, oldest: null };
        byKey.set(recordKey, g);
      }
      g.count++;
      const w = whenOf(entry);
      const d = w ? new Date(w) : null;
      if (d && !isNaN(d) && (!g.oldest || d < g.oldest)) g.oldest = d;
    }
  }
  return [...byKey.values()].sort((a, b) => (a.oldest ? a.oldest.getTime() : Infinity) - (b.oldest ? b.oldest.getTime() : Infinity));
}

module.exports = { scanAwaiting, isAwaiting };
