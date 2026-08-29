import { PrismaClient } from './src/generated/client/index.js';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import crypto from 'crypto';

const connectionString = process.env.DATABASE_URL;
const pool = new pg.Pool({ connectionString });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  const jobId = '758fbc93-5b70-4163-bb61-ddab4770b3c2';
  const job = await prisma.phase1_3Job.findUnique({
    where: { id: jobId },
    include: { keyword: true, content_blueprint: true }
  });

  const phase1_2 = await prisma.competitorAnalysis.findFirst({
    where: { keyword_id: job.keyword_id }
  });

  const keyword = await prisma.keyword.findUnique({
    where: { id: job.keyword_id },
    include: { project: { include: { website_profile: true } } }
  });
  
  const website = keyword.project.website_profile;
  const phase1_2_time = phase1_2?.updated_at?.getTime();
  const website_time = website?.updated_at?.getTime();
  
  const oldParts = ['generate_blueprint', job.keyword_id, phase1_2_time, website_time].filter(p => p !== undefined && p !== null);
  const newParts = ['generate_blueprint_v2', job.keyword_id, phase1_2_time, website_time].filter(p => p !== undefined && p !== null);
  
  const oldCacheKey = crypto.createHash('sha256').update(oldParts.join('|')).digest('hex');
  const newCacheKey = crypto.createHash('sha256').update(newParts.join('|')).digest('hex');
  
  console.log(`Expected Old Cache Key: ${oldCacheKey}`);
  console.log(`Expected New Cache Key: ${newCacheKey}`);
  
  const caches = await prisma.aICache.findMany({
    where: { phase: '1.3' },
    orderBy: { createdAt: 'desc' }
  });
  
  for (const c of caches) {
    if (c.cacheKey === oldCacheKey) {
      console.log(`\nMATCHES OLD CACHE KEY`);
    } else if (c.cacheKey === newCacheKey) {
      console.log(`\nMATCHES NEW CACHE KEY`);
    } else {
      continue;
    }
    
    console.log(`Cache Key: ${c.cacheKey}`);
    console.log(`CreatedAt: ${c.createdAt}`);
    const rawResultStr = typeof c.result === 'string' ? c.result : JSON.stringify(c.result);
    try {
      let parsed = JSON.parse(rawResultStr);
      if (typeof parsed === 'string') parsed = JSON.parse(parsed); 
      console.log(`RAW LLM internal_links:`, parsed.internal_links);
      console.log(`RAW LLM trust_elements:`, parsed.trust_elements);
      console.log(`RAW LLM faqs length:`, parsed.faqs?.length);
    } catch (e) {
      console.log(`RAW LLM output could not be parsed: ${rawResultStr.substring(0, 100)}`);
    }
  }

}

main().catch(console.error).finally(() => prisma.$disconnect());
