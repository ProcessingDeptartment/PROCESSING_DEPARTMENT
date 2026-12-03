// The size_grade seed (prisma/migrations/20261203090100_size_grade) must name every grading option
// with the same code the box codes use (src/box-code.js). No database. Run:
//   node scripts/test-size-grade-seed.mjs
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import assert from 'assert';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { ruleFor, openBinCode } = require('../src/box-code.js');

const sql = fs.readFileSync(path.join(ROOT, 'prisma/migrations/20261203090100_size_grade/migration.sql'), 'utf8');
const val = (s) => (s === 'NULL' ? null : s === 'true' ? true : s === 'false' ? false : /^'/.test(s) ? s.slice(1, -1).replace(/''/g, "'") : Number(s));
const rows = [...sql.matchAll(/^\s*\(('[^']*(?:''[^']*)*'), ('[^']*'), ('[^']*'|NULL), (true|false), ('[^']*'|NULL), (true|false), (\d+)\)/gm)]
  .map((m) => m.slice(1).map(val))
  .map(([source, label, code, isB, sales, active, position]) => ({ source, label, code, isB, sales, active, position }));

for (const src of ['cultivated', 'ranched']) {
  const key = 'grading-production-log-' + src;
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/record-defs', key + '.json'), 'utf8'));
  const opts = cfg.roster.columns.find((c) => c.key === 'sizeGrade').options;
  const seeded = rows.filter((r) => r.source === src);
  assert.deepStrictEqual(seeded.map((r) => r.label), opts, src + ': seed labels = grading options, same order');
  const rule = ruleFor(key);
  for (const r of seeded) {
    // the box code of bin 1 is "<grade code>-01": the seed's code is exactly that prefix
    assert.strictEqual(openBinCode(rule, { sizeGrade: r.label, binNo: '1' }), r.code + '-01', src + ' ' + r.label);
    assert.strictEqual(r.isB, r.label.startsWith(cfg.roster.fixedGroups.bGradePrefix), src + ' ' + r.label + ' B flag');
    assert.strictEqual(r.active, true);
  }
}
const codes = rows.map((r) => r.code).filter(Boolean);
assert.strictEqual(new Set(codes).size, codes.length, 'grade codes unique');
assert.deepStrictEqual(rows.filter((r) => r.sales).map((r) => [r.code, r.sales]), [['1720', 'DRYJ1720'], ['3639', 'DRYJ3639']], 'only confirmed sales codes');
assert.ok(rows.filter((r) => r.source === 'legacy-7.4.8').every((r) => !r.active && r.code === null), 'legacy 7.4.8 ranges kept, inactive');
console.log(`size-grade seed: all tests passed (${rows.length} rows)`);
