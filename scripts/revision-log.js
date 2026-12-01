// Which document revision was in force at a moment, from the document_revision:<key> log -- the same rule the app
// uses (DocumentRevision.getCurrent takes the LAST entry, not the highest number). Entries can be backdated or set
// lower to correct a mistake (Chiller 12 -> 10, LHA 9 -> 3), so: of the entries dated on or before that moment, the
// one entered most recently wins, and its date is the revision date.

// rows: KeyValue rows { key, value } for keys starting 'document_revision:' -> Map recordKey -> [{ rev, at, seq }]
function loadRevisionLogs(rows) {
  const logs = new Map();
  for (const r of rows || []) {
    let list; try { list = JSON.parse(r.value); } catch { continue; }
    if (!Array.isArray(list)) continue;
    logs.set(r.key.slice('document_revision:'.length), list.map((e, seq) => {
      const t = Number(e.changedAt);
      return { rev: Number(e.revisionNumber), at: Number.isFinite(t) ? (t < 1e12 ? t * 1000 : t) : Date.parse(e.changedAt), seq };
    }).filter((e) => Number.isFinite(e.rev) && Number.isFinite(e.at)));
  }
  return logs;
}

// -> { revision, revisionDate (YYYY-MM-DD) | null }; startRev when nothing is logged by then.
function revisionAt(logs, recordKey, whenMs, startRev) {
  const hit = (logs.get(recordKey) || []).filter((e) => e.at <= whenMs).sort((a, b) => a.seq - b.seq).at(-1);
  if (hit) return { revision: hit.rev, revisionDate: new Date(hit.at).toISOString().slice(0, 10) };
  return { revision: Number.isInteger(startRev) ? startRev : 1, revisionDate: null };
}

module.exports = { loadRevisionLogs, revisionAt };
