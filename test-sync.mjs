import 'dotenv/config';
import { runGscSync } from './src/lib/seo/gsc-sync.js';
import { prisma } from './src/lib/prisma.js';

async function main() {
  const projectId = '51428ded-b021-4795-8e21-0ab25ed31348';
  const jobId = 'test-job-' + Date.now();
  const startDate = new Date('2026-07-02T00:00:00Z');
  const endDate = new Date('2026-08-27T23:59:59Z');

  // Create dummy sync job
  await prisma.gSCSyncJob.create({
    data: {
      id: jobId,
      project_id: projectId,
      sync_type: 'historical',
      status: 'running',
      start_date: startDate,
      end_date: endDate
    }
  });

  console.log(`Starting sync test for job ${jobId}...`);
  await runGscSync(projectId, jobId, startDate, endDate);
  
  console.log('Done.');
}

main().catch(console.error).finally(() => prisma.$disconnect());
