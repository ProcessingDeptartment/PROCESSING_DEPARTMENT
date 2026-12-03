// Proves the page and the server name boxes the same way (REC 7.4.8 plan, Phase 0.1). No database.
//   node scripts/test-box-code.mjs
//
// The page's code function is taken from public/lib/form-record.js itself (computeRowDerived), not
// copied, so a change on either side that makes them differ fails here.
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import assert from 'assert';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { ruleFor, boxCode, openBinCode, joinCode } = require('../src/box-code.js');
const { extractBoxes } = require('../src/closed-box.js');
const { extractEdges } = require('../src/stock-link.js');

// ---- pull computeRowDerived out of form-record.js by brace matching
const src = fs.readFileSync(path.join(ROOT, 'public/lib/form-record.js'), 'utf8');
function extractFn(name) {
  const start = src.indexOf('function ' + name + '(');
  assert.ok(start >= 0, name + ' not found in form-record.js');
  let i = src.indexOf('{', start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) break;
  }
  return src.slice(start, i + 1);
}
const pageDerived = new Function('diffHHMM', 'lookupMapValue', extractFn('computeRowDerived') + '\nreturn computeRowDerived;')(() => '', () => '');

// The box sheet must build box codes with computeRowDerived on the binIdColumn (not its own rule).
assert.ok(/const codeOf = [\s\S]{0,300}computeRowDerived\(_binIdCol,/.test(src), 'box sheet codeOf no longer uses computeRowDerived');

const KEYS = ['grading-production-log-cultivated', 'grading-production-log-ranched'];
const upper = (s) => s.toUpperCase();
let checked = 0;

for (const key of KEYS) {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/record-defs', key + '.json'), 'utf8'));
  const col = cfg.roster.columns.find((c) => c.key === cfg.roster.binIdColumn);
  const grades = cfg.roster.columns.find((c) => c.key === 'sizeGrade').options;
  const rule = ruleFor(key);
  // every option has a code in the map (else the page would show the raw label)
  for (const g of grades) assert.ok(col.deriveJoin.codeMap.sizeGrade[g] != null, key + ': no code for "' + g + '"');

  for (const g of grades) {
    for (const seq of [1, 2, 9, 10, 25, 99, 100, 123]) {
      const row = { sizeGrade: g, binNo: String(seq) };
      // open bin: page code == server code (upper-cased)
      assert.strictEqual(openBinCode(rule, row), upper(pageDerived(col, row)), `${key} ${g} open ${seq}`);
      assert.strictEqual(joinCode(col.deriveJoin, row), pageDerived(col, row));
      // full boxes: box k of n is the page code with the counter at seq - n + k
      for (const n of [1, 3]) for (let k = 0; k < n; k++) {
        if (seq - n + k < 1) continue;
        assert.strictEqual(boxCode(rule, row, k, n), upper(pageDerived(col, { ...row, binNo: seq - n + k })), `${key} ${g} box ${k}/${n} at ${seq}`);
        checked++;
      }
    }
  }
}

// ---- known examples from the plan
{
  const c = ruleFor('grading-production-log-cultivated');
  assert.strictEqual(boxCode(c, { sizeGrade: '17g-20g', binNo: '26' }, 0, 1), '1720-25');
  assert.strictEqual(boxCode(c, { sizeGrade: 'B — 17g-20g', binNo: '3' }, 0, 1), '1720B-02');
  const r = ruleFor('grading-production-log-ranched');
  assert.strictEqual(boxCode(r, { sizeGrade: '51-80g', binNo: '8' }, 0, 1), '5180-07');
  assert.strictEqual(openBinCode(r, { sizeGrade: 'Dark — under 100g', binNo: '3' }), 'DKU100-03');
  assert.strictEqual(openBinCode(r, { sizeGrade: 'B — Under 50g', binNo: '12' }), 'U50B-12');
  assert.strictEqual(openBinCode(r, { sizeGrade: '', binNo: '12' }), '');
}

// ---- closed_box and stock_link give the same codes for the same entry (the original bug)
for (const [key, grade, expect] of [
  ['grading-production-log-cultivated', '17g-20g', ['1720-25', '1720-26', '1720-27']],
  ['grading-production-log-cultivated', 'B — 8g-10g', ['0810B-25', '0810B-26', '0810B-27']],
  ['grading-production-log-ranched', 'Dark — 100g+', ['DK100+-25', 'DK100+-26', 'DK100+-27']],
]) {
  const entries = [{ id: 't1', values: { jobNo: '3CP999', gradingDate: '2026-12-03' }, roster: [{ sizeGrade: grade, binNo: 28, fullBoxWeight: '10 + 10.5 + 11', finalBinWeight: '2' }] }];
  const boxes = extractBoxes(key, entries).map((b) => b.boxCode);
  const edges = extractEdges(key, entries).edges;
  assert.deepStrictEqual(boxes, expect, key + ' closed_box');
  assert.deepStrictEqual(edges.filter((e) => e.kind === 'box').map((e) => e.toKey), expect, key + ' stock_link boxes');
  assert.strictEqual(edges.find((e) => e.kind === 'open').toKey, expect[0].replace(/-\d+$/, '-28'), key + ' stock_link open bin');
}

console.log(`box-code: all tests passed (${checked} page/server box codes compared)`);
