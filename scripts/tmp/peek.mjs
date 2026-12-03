import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();
console.log(await p.$queryRawUnsafe(`SELECT column_name FROM information_schema.columns WHERE table_name='sub_dry_cooking' AND column_name IN ('source')`));
console.log(await p.$queryRawUnsafe(`SELECT "jobNo", source FROM sub_dry_cooking WHERE source IS DISTINCT FROM 'manual'`));
await p.$disconnect();
