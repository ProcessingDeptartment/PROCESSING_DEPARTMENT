// Run the whole archive in one go (MD/10_Archive-System.md). Each step only writes what is new or changed, so this
// is safe to run as often as you like:
//
//   1. Record template revisions      scripts/archive-record-def-history.mjs -> PROCESSING ARCHIVE\record-defs
//   2. Policies, procedures, SOPs,    scripts/archive-documents.mjs       -> PROCESSING ARCHIVE\policies ... , record-defs
//      PRPs, current record templates
//   3. All submitted records + CSV    scripts/archive-completed-records.mjs -> PROCESSING ARCHIVE\completed-records, csv
//   4. Database change archive        scripts/archive-changes.js          -> ..\DB ARCHIVE, ..\DB EXPORTS
//   5. Database backup (full JSON)    scripts/backup.js                   -> ..\Neon Database Export  (logs to BackupRun)
//   6. Photos (record images)         scripts/image-archive-agent.mjs --once -> Images folder
//   7. Real PDFs (online print)       scripts/archive-pdfs.mjs            -> PROCESSING ARCHIVE\pdf
//   8. PDF export (by job / month)    scripts/export-pdfs.mjs             -> 27. Completed records
//
// A failed step does not stop the ones after it; the summary at the end says what failed, and the exit code is 1.
// Nothing here is wired into the existing scheduled database archive -- run this (or scripts\archive-all.cmd) yourself.
//
//   node scripts/archive-all.mjs [--skip-db] [--skip-pdfs] [--skip-photos] [--csv-all]
//   --csv-all: the database step writes a CSV for every table this run (changed or not, empty ones included).

import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);

const steps = [
  { name: 'Record template revisions (every version)', script: 'scripts/archive-record-def-history.mjs' },
  { name: 'Documents and current record templates', script: 'scripts/archive-documents.mjs' },
  { name: 'Submitted records and CSV files', script: 'scripts/archive-completed-records.mjs' },
  // Run the heavy DB step last: it holds a 237-table repeatable-read transaction for ~2-3 minutes,
  // after which Neon's direct-connection compute briefly suspends. Running it last avoids that
  // recovery window blocking the lighter Prisma steps above.
  { name: 'Database change archive', script: 'scripts/archive-changes.js', skip: args.includes('--skip-db'), args: args.includes('--csv-all') ? ['--csv-all'] : [] },
  { name: 'Database backup (full JSON)', script: 'scripts/backup.js', skip: args.includes('--skip-db') },
  { name: 'Photos (record images)', script: 'scripts/image-archive-agent.mjs', args: ['--once'], skip: args.includes('--skip-photos') },
  { name: 'PDFs (online print layout)', script: 'scripts/archive-pdfs.mjs', skip: args.includes('--skip-pdfs') },
  { name: 'PDF export (by job / month)', script: 'scripts/export-pdfs.mjs', skip: args.includes('--skip-pdfs') },
];

const results = [];
const started = Date.now();
for (const [i, step] of steps.entries()) {
  if (step.skip) { results.push({ ...step, status: 'skipped' }); continue; }
  console.log(`\n=== ${i + 1}/${steps.length}  ${step.name}  (${step.script}) ===`);
  const t = Date.now();
  const r = spawnSync(process.execPath, [step.script, ...(step.args || [])], { cwd: ROOT, stdio: 'inherit' });
  const ok = r.status === 0;
  results.push({ ...step, status: ok ? 'ok' : 'FAILED' + (r.error ? ' (' + r.error.message + ')' : ' (exit ' + r.status + ')'), secs: Math.round((Date.now() - t) / 1000) });
}

console.log('\n=== Archive run finished ' + new Date().toISOString() + ' (' + Math.round((Date.now() - started) / 1000) + 's) ===');
for (const r of results) console.log('  ' + r.status.padEnd(8) + ' ' + r.name + (r.secs != null ? '  ' + r.secs + 's' : ''));
process.exit(results.some((r) => r.status.startsWith('FAILED')) ? 1 : 0);
