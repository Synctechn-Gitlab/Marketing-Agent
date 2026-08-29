import { PrismaClient } from './src/generated/client/index.js';
import { processPhase1_3Job } from './src/lib/seo/phase1-3.js';

const prisma = new PrismaClient();

async function main() {
  const jobId = '758fbc93-5b70-4163-bb61-ddab4770b3c2';
  const job = await prisma.phase1_3Job.findUnique({ where: { id: jobId } });
  if (!job) return console.log('Job not found');
  const keywordId = job.keyword_id;
  const keyword = await prisma.keyword.findUnique({ where: { id: keywordId } });
  const projectId = keyword.project_id;
  
  console.log(`Starting Phase 1.3 Generation for Keyword: ${keyword.keyword}`);
  
  // Execute the job
  await processPhase1_3Job(projectId, keywordId);
  
  const bp = await prisma.contentBlueprint.findUnique({ where: { keyword_id: keywordId } });
  console.log(`\n=== FINAL CONTENT BLUEPRINT ===`);
  console.log(`faqs count: ${bp.faqs?.length || 0}`);
  console.log(`internal_links count: ${bp.internal_links?.length || 0}`);
  console.log(`trust_elements count: ${bp.trust_elements?.length || 0}`);
  
  const fieldsToCheck = [
    'internal_links', 'trust_elements', 'external_references', 
    'content_depth', 'cannibalization', 'differentiation_strategy'
  ];
  
  for (const field of fieldsToCheck) {
    console.log(`${field} is null? ${bp[field] === null}`);
  }
  
  const caches = await prisma.aICache.findMany({
    where: { phase: '1.3' },
    orderBy: { createdAt: 'desc' },
    take: 1
  });
  
  if (caches.length > 0) {
    console.log(`\nCache used provider: ${caches[0].provider}`);
    console.log(`Cache used model: ${caches[0].model}`);
    console.log(`Cache key generated: ${caches[0].cacheKey}`);
  }
}

main().catch(console.error).finally(() => prisma.$disconnect());
