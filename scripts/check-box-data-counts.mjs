// Read-only: counts the box data that REC 7.4.8 Phase 0 needs to be empty before it changes box codes.
//   node --env-file=.env scripts/check-box-data-counts.mjs   (needs DATABASE_URL; writes nothing)
// Load .env with: node --env-file=.env scripts/check-box-data-counts.mjs
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const host = (process.env.DATABASE_URL || '').replace(/^.*@([^/:]+).*$/, '$1');
console.log('Database host:', host);

const keys = [
  'formrecord:grading-production-log-cultivated',
  'formrecord:grading-production-log-ranched',
  'formrecord:closed-box-inspection',
  'formrecord:dry-labelling-list',
];
try {
  const total = await prisma.keyValue.count();
  const last = await prisma.keyValue.findFirst({ orderBy: { updatedAt: 'desc' }, select: { updatedAt: true } });
  console.log(`KeyValue keys: ${total}, last saved ${last?.updatedAt?.toISOString()}`);
  for (const key of keys) {
    const row = await prisma.keyValue.findUnique({ where: { key }, select: { value: true, updatedAt: true } });
    if (!row) { console.log(`${key}: no key`); continue; }
    let n = '?', fullBoxes = 0;
    try {
      const v = JSON.parse(row.value);
      const list = Array.isArray(v) ? v : Object.values(v || {});
      n = list.length;
      for (const s of list) for (const r of (s?.data?.roster || s?.roster || [])) fullBoxes += (r?.fullBoxWeight || []).length || 0;
    } catch { /* unparsable value: report length only */ }
    console.log(`${key}: length ${row.value.length}, entries ${n}, full boxes ${fullBoxes}, saved ${row.updatedAt.toISOString()}`);
  }
  console.log('closed_box rows:', await prisma.closedBox.count());
  console.log('stock_link rows:', await prisma.stockLink.count());
} finally {
  await prisma.$disconnect();
}
