// One rule for box / bin codes, shared by everything on the server that names a box
// (closed_box, stock_link, and later REC 7.4.8 allocation). REC 7.4.8 plan, Phase 0.1.
//
// The page (public/lib/form-record.js computeRowDerived, deriveJoin branch) shows a bin's code as
// the grading definition's binIdColumn.deriveJoin: each part mapped through `codeMap`, padded with
// `pad`, joined with `sep` -> e.g. 17g-20g + bin 25 = "1720-25". A full box takes the code of its
// moment: box k (0-based) of n on a row whose counter now reads `seq` is that join with the
// counter at seq - n + k. The canonical stored form is that on-screen code, trimmed and
// upper-cased ("1720-25", "1720B-02", "DKU100-03").
//
// The rule is read from the same file the page reads, public/data/record-defs/<key>.json (the
// export of the database definition, deployed with the API too), so page and server cannot use
// different maps. scripts/test-box-code.mjs proves this function equals the page's.

const fs = require('fs');
const path = require('path');

const DEFS_DIR = path.join(__dirname, '..', 'public', 'data', 'record-defs');

// Same normalisation on write and on lookup: trim + upper-case.
const normCode = (v) => String(v == null ? '' : v).trim().toUpperCase();

// Exactly the page's deriveJoin (form-record.js computeRowDerived). Keep the two identical.
function joinCode(deriveJoin, row) {
  const cm = deriveJoin.codeMap || {};
  const pd = deriveJoin.pad || {};
  const parts = deriveJoin.parts.map((k) => {
    let v = String(row[k] == null ? '' : row[k]).trim();
    if (cm[k] && cm[k][v] != null) v = String(cm[k][v]);
    if (pd[k] && v) v = v.padStart(pd[k], '0');
    return v;
  });
  return parts.every(Boolean) ? parts.join(deriveJoin.sep == null ? '-' : deriveJoin.sep) : '';
}

// Rule from a definition config: { deriveJoin, gradeKey, seqKey }. Throws if the definition does
// not name its code column, so a box is never stored under a guessed code.
function ruleFromConfig(cfg) {
  const roster = cfg && cfg.roster;
  const fg = roster && roster.fixedGroups;
  const col = roster && roster.binIdColumn && (roster.columns || []).find((c) => c.key === roster.binIdColumn);
  if (!fg || !col || !col.deriveJoin) throw new Error('box-code: ' + (cfg && cfg.recordKey) + ' has no roster.binIdColumn with deriveJoin');
  const seqKey = fg.seqColumn || 'binNo';
  if (!col.deriveJoin.parts.includes(seqKey)) throw new Error('box-code: ' + cfg.recordKey + ' code does not include ' + seqKey);
  return { deriveJoin: col.deriveJoin, gradeKey: fg.column || 'sizeGrade', seqKey };
}

const cache = new Map(); // recordKey -> { mtimeMs, rule }
function ruleFor(recordKey) {
  const file = path.join(DEFS_DIR, encodeURIComponent(recordKey) + '.json');
  const mtimeMs = fs.statSync(file).mtimeMs;
  const hit = cache.get(recordKey);
  if (hit && hit.mtimeMs === mtimeMs) return hit.rule;
  const rule = ruleFromConfig(JSON.parse(fs.readFileSync(file, 'utf8')));
  cache.set(recordKey, { mtimeMs, rule });
  return rule;
}

// Code of the bin as the row stands (the open bin), canonical form. '' if the row is incomplete.
function openBinCode(rule, row) {
  return normCode(joinCode(rule.deriveJoin, row));
}

// Code of full box k (0-based) of n on this row, canonical form. '' if the row is incomplete.
function boxCode(rule, row, k, n) {
  const seq = parseInt(row[rule.seqKey], 10);
  if (isNaN(seq)) return '';
  return normCode(joinCode(rule.deriveJoin, { ...row, [rule.seqKey]: seq - n + k }));
}

module.exports = { normCode, joinCode, ruleFromConfig, ruleFor, openBinCode, boxCode };
