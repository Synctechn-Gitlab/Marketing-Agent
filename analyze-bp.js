const { PrismaClient } = require('./src/generated/client/index.js');
const { PrismaPg } = require('@prisma/adapter-pg');
const pg = require('pg');
require('dotenv').config();

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  const kws = [
    { name: 'Blog', id: '4c9fd98f-79ca-4a40-a54a-66d4eb1f3ded' },
    { name: 'Service', id: '55d5f1ea-96dc-477e-ae1b-a56022cab2c8' }
  ];
  
  for (const kw of kws) {
    console.log(`\n=================== ${kw.name.toUpperCase()} ===================`);
    const bp = await prisma.contentBlueprint.findUnique({ where: { keyword_id: kw.id } });
    if (!bp) {
      console.log(`FAIL: ContentBlueprint not created for ${kw.name}`);
      continue;
    }

    const caches = await prisma.aICache.findMany({
      where: { cacheKey: { contains: kw.id }, phase: '1.3' },
      orderBy: { createdAt: 'desc' }
    });
    
    console.log(`ContentBlueprint ID: ${bp.id}`);
    if (caches.length > 0) {
      console.log(`Cache key used: ${caches[0].cacheKey}`);
      console.log(`Provider/Model: ${caches[0].provider} / ${caches[0].model}`);
    } else {
      console.log(`Cache key used: NONE`);
    }
    
    const faqs = bp.faqs || [];
    const internal_links = bp.internal_links || [];
    const trust_elements = bp.trust_elements || [];
    
    console.log(`FAQ count: ${faqs.length}`);
    console.log(`internal_links count: ${internal_links.length}`);
    console.log(`trust_elements count: ${trust_elements.length}`);
  }
}
main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
