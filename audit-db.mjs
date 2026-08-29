import { PrismaClient } from './src/generated/client/index.js';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';

const connectionString = process.env.DATABASE_URL;
const pool = new pg.Pool({ connectionString });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  // Find the latest Phase 1.3 job and blueprint
  const job = await prisma.phase1_3Job.findFirst({
    orderBy: { started_at: 'desc' },
    include: {
      content_blueprint: true,
      keyword: true
    }
  });

  if (!job) {
    console.log("No Phase 1.3 job found.");
    return;
  }

  console.log("=== LATEST PHASE 1.3 JOB ===");
  console.log(`Job ID: ${job.id}`);
  console.log(`Status: ${job.status}`);
  console.log(`Keyword: ${job.keyword.keyword}`);

  // Fetch Phase 1.2 analysis for this keyword
  const phase1_2 = await prisma.competitorAnalysis.findFirst({
    where: { keyword_id: job.keyword_id }
  });

  console.log("\n=== PHASE 1.2 DATA ===");
  if (!phase1_2) {
    console.log("No CompetitorAnalysis found.");
  } else {
    console.log(`UpdatedAt: ${phase1_2.updated_at}`);
    console.log("internal_link_strategy:", JSON.stringify(phase1_2.internal_link_strategy, null, 2)?.substring(0, 500));
    console.log("trust_strategy:", JSON.stringify(phase1_2.trust_strategy, null, 2)?.substring(0, 500));
  }

  console.log("\n=== PHASE 1.3 DATA (ContentBlueprint) ===");
  const bp = job.content_blueprint;
  if (!bp) {
    console.log("No blueprint found for this job.");
  } else {
    console.log(`CreatedAt: ${bp.created_at}`);
    console.log(`UpdatedAt: ${bp.updated_at}`);
    console.log("internal_links:", JSON.stringify(bp.internal_links, null, 2)?.substring(0, 500));
    console.log("trust_elements:", JSON.stringify(bp.trust_elements, null, 2)?.substring(0, 500));
  }

  console.log("\n=== AICACHE RECORDS ===");
  const caches = await prisma.aICache.findMany({
    where: { phase: '1.3' },
    orderBy: { createdAt: 'desc' },
    take: 5
  });

  if (caches.length === 0) {
    console.log("No AI cache records for phase 1.3 found.");
  } else {
    for (const c of caches) {
      console.log(`\nCache Key: ${c.cacheKey}`);
      console.log(`Provider: ${c.provider}, Model: ${c.model}`);
      console.log(`CreatedAt: ${c.createdAt}, ExpiresAt: ${c.expiresAt}`);
      console.log(`Result sample: ${JSON.stringify(c.result).substring(0, 200)}`);
    }
  }
}

main().catch(console.error).finally(() => prisma.$disconnect());
