const { PrismaClient } = require('./src/generated/client');
const { processPhase1_2Job } = require('./src/lib/seo/phase1-2');
const prisma = new PrismaClient();
require('dotenv').config();

async function run() {
  const job = await prisma.phase1_2Job.findFirst({
    orderBy: { started_at: 'desc' },
    include: { keyword: true }
  });

  if (!job) {
    console.log("No job found");
    return;
  }

  console.log("Retrying job:", job.id, "for project:", job.project_id, "keyword:", job.keyword_id);
  
  await processPhase1_2Job(job.id, job.project_id, job.keyword_id);
  
  const updatedJob = await prisma.phase1_2Job.findUnique({ where: { id: job.id } });
  console.log("New status:", updatedJob.status);
  console.log("New error:", updatedJob.error_message);
}

run().catch(console.error).finally(() => prisma.$disconnect());
