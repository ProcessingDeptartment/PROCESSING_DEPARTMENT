// Refuse a whole-list save that would drop submitted entries (formrecord:* / monitoring_log:* keys).
// On 2026-11-24 one tablet with a stale list saved monitoring_log:dry-monitoring and wiped 24 other people's
// checks. Submitted entries leave only through the delete-submission route (two sign-offs, audit row), which does
// not come through PUT, so a PUT that loses one is always a stale or half-loaded list. Drafts may still be discarded.

const isListKey = (key) => /^(formrecord|monitoring_log):/.test(String(key || ''));

function parseList(v) {
  if (v == null || v === '') return [];
  try { const a = JSON.parse(v); return Array.isArray(a) ? a : null; } catch { return null; }
}

// -> { ok: true } or { ok: false, status, error, lost: [ids] }
function guardWrite(key, prevValue, nextValue) {
  if (!isListKey(key)) return { ok: true };
  const prev = parseList(prevValue), next = parseList(nextValue);
  if (!prev || !next) return { ok: true };            // not a list: other guards / validation deal with it
  const keep = new Set(next.map((e) => e && e.id).filter(Boolean));
  const lost = prev.filter((e) => e && e.id && e.status !== 'draft' && !keep.has(e.id)).map((e) => e.id);
  if (!lost.length) return { ok: true };
  return {
    ok: false, status: 409, lost,
    error: `Not saved: this device's list is out of date and would remove ${lost.length} submitted entr${lost.length === 1 ? 'y' : 'ies'} saved by others. Reload the page and try again. (To delete a submission, use Delete.)`,
  };
}

module.exports = { guardWrite, isListKey };
