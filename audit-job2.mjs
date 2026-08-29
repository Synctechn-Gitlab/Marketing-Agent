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
  
  const newParts = ['generate_blueprint_v2', job.keyword_id, phase1_2_time, website_time].filter(p => p !== undefined && p !== null);
  const newCacheKey = crypto.createHash('sha256').update(newParts.join('|')).digest('hex');
  
  const cache = await prisma.aICache.findUnique({
    where: { cacheKey: newCacheKey }
  });
  
  if (cache) {
    console.log(`Provider: ${cache.provider}`);
    console.log(`Model: ${cache.model}`);
    console.log(`Raw LLM Result:`, cache.result?.substring(0, 500) + '...');
    
    // Dump actual raw text
    const rawResultStr = typeof cache.result === 'string' ? cache.result : JSON.stringify(cache.result);
    try {
      let parsed = JSON.parse(rawResultStr);
      if (typeof parsed === 'string') parsed = JSON.parse(parsed); 
      console.log(`\nKeys present in JSON: ${Object.keys(parsed).join(', ')}`);
    } catch (e) {
      console.log(`Could not parse json`);
    }
  }

}

main().catch(console.error).finally(() => prisma.$disconnect());
