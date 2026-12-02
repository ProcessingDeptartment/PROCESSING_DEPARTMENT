// Read-only: prints what the daily verification email WOULD list, and what the old query found.
// Sends nothing. Usage: node scripts/dryrun-verification-summary.js
const fs = require('fs');
const path = require('path');
for (const l of fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split(/\r?\n/)) {
  const m = l.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const { PrismaClient } = require('@prisma/client');
const { scanAwaiting } = require('../src/jobs/awaiting-scan');

(async () => {
  const prisma = new PrismaClient();
  const groups = await scanAwaiting(prisma);
  let total = 0;
  for (const g of groups) {
    total += g.count;
    console.log(`${(g.docNo + ' ' + g.name).trim().padEnd(60)} ${String(g.count).padStart(4)}  oldest ${g.oldest ? g.oldest.toISOString().slice(0, 10) : '-'}`);
  }
  console.log(`\nNEW email: ${total} entries across ${groups.length} record types`);

  const tables = ['sub_abalone_receiving', 'sub_drying_process', 'sub_dry_cooking', 'sub_dry_monitoring',
    'sub_dried_abalone_transfer', 'sub_grading_production_log_cultivated', 'sub_salting_oosw'];
  const sql = tables.map((t) => `SELECT '${t}' t, "submissionGroupId" g FROM ${t} WHERE "submissionGroupId" IS NOT NULL AND ("rawJson"::json->>'verification') IS NULL`).join(' UNION ALL ');
  const old = await prisma.$queryRawUnsafe(`SELECT COUNT(*)::int n, COUNT(DISTINCT (t, g))::int d FROM (${sql}) x`);
  console.log(`OLD email: ${old[0].n} rows / ${old[0].d} groups (7 hardcoded tables only)`);
  await prisma.$disconnect();
})().catch((e) => { console.error(e.message); process.exit(1); });
