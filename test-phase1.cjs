const { prisma } = require('./src/lib/prisma.js');
const { processPhase1Job } = require('./src/lib/seo/phase1.js');

async function run() {
  try {
    const job = await prisma.phase1Job.findFirst({ orderBy: { created_at: 'desc' } });
    if (!job) {
      console.log('No job found');
      return;
    }
    await processPhase1Job(job.id, job.project_id, job.keyword_id);
    console.log('Done');
  } catch (e) {
    console.error(e);
  } finally {
    await prisma.$disconnect();
  }
}
run();
