import { prisma } from './src/lib/prisma.js';
import { processPhase1_3Job } from './src/lib/seo/phase1-3.js';

async function main() {
  console.log("Identifying keywords...");
  const kws = await prisma.keyword.findMany({
    where: {
      keyword: { in: ['software development company', 'ai development companies'] }
    },
    include: { project: true }
  });

  for (const kw of kws) {
    console.log(`\nProcessing ${kw.keyword} (${kw.id})`);
    
    // Delete existing job and blueprint
    await prisma.phase1_3Job.deleteMany({ where: { keyword_id: kw.id } });
    await prisma.contentBlueprint.deleteMany({ where: { keyword_id: kw.id } });
    
    // Delete cache related to this blueprint
    await prisma.aICache.deleteMany({ 
      where: { 
        cacheKey: { contains: kw.id },
        phase: '1.3'
      }
    });
    
    // Create new Phase 1.3 job
    await prisma.phase1_3Job.create({
      data: {
        keyword_id: kw.id,
        project_id: kw.project_id,
        status: 'pending'
      }
    });

    console.log(`Triggering generation...`);
    await processPhase1_3Job(kw.project_id, kw.id);

    const bp = await prisma.contentBlueprint.findUnique({ where: { keyword_id: kw.id } });
    if (!bp) {
      console.log(`FAIL: ContentBlueprint not created for ${kw.keyword}`);
      continue;
    }

    const caches = await prisma.aICache.findMany({
      where: { cacheKey: { contains: kw.id }, phase: '1.3' },
      orderBy: { createdAt: 'desc' }
    });
    
    console.log(`\n=================== ${kw.keyword.toUpperCase()} ===================`);
    console.log(`ContentBlueprint ID: ${bp.id}`);
    if (caches.length > 0) {
      console.log(`Cache key used: ${caches[0].cacheKey}`);
      console.log(`Provider/Model: ${caches[0].provider} / ${caches[0].model}`);
    } else {
      console.log(`Cache key used: NONE`);
    }
    
    console.log(`FAQ count: ${bp.faqs ? bp.faqs.length : 0}`);
    console.log(`internal_links count: ${bp.internal_links ? bp.internal_links.length : 0}`);
    console.log(`trust_elements count: ${bp.trust_elements ? bp.trust_elements.length : 0}`);
    
    const p12 = await prisma.competitorAnalysis.findUnique({ where: { keyword_id: kw.id } });
    if (p12) {
      console.log(`Phase 1.2 internal_link_strategy exists: ${!!p12.internal_link_strategy}`);
      console.log(`Phase 1.2 trust_strategy exists: ${!!p12.trust_strategy}`);
    }
  }
}

main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
