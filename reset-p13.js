const { PrismaClient } = require('./src/generated/client/index.js');
const { PrismaPg } = require('@prisma/adapter-pg');
const pg = require('pg');
require('dotenv').config();

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  const kwIds = [
    '4c9fd98f-79ca-4a40-a54a-66d4eb1f3ded',
    '55d5f1ea-96dc-477e-ae1b-a56022cab2c8'
  ];
  await prisma.phase1_3Job.deleteMany({ where: { keyword_id: { in: kwIds } } });
  await prisma.contentBlueprint.deleteMany({ where: { keyword_id: { in: kwIds } } });
  await prisma.aICache.deleteMany({ where: { phase: '1.3' } });
  console.log("Phase 1.3 DB and Cache Cleared!");
}
main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
