async function run() {
  const { prisma } = await import('./src/lib/prisma.js');
  const job = await prisma.phase1_4Job.findFirst({
    include: { keyword: true }
  });
  if (!job) {
    console.log("No phase 1.4 job found");
    process.exit(0);
  }
  console.log(`Running phase 1.4 for keyword: ${job.keyword.keyword}`);
  
  const { processPhase1_4Job } = await import('./src/lib/seo/phase1-4.js');
  await processPhase1_4Job(job.project_id, job.keyword_id);
  
  const draft = await prisma.contentDraft.findUnique({
    where: { keyword_id: job.keyword_id }
  });
  
  console.log("--- INTRO ---");
  console.log(draft.sections.find(s => s.section_id === 'intro')?.content);
  
  console.log("--- SEC 0 ---");
  console.log(draft.sections.find(s => s.section_id === 'sec_0')?.content);
  
  process.exit(0);
}

run().catch(console.error);
