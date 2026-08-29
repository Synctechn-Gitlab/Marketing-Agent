import { prisma } from './src/lib/prisma.js';
async function r() {
  await prisma.contentDraft.deleteMany({
    where: {
      keyword_id: { in: ['4c9fd98f-79ca-4a40-a54a-66d4eb1f3ded', '55d5f1ea-96dc-477e-ae1b-a56022cab2c8'] }
    }
  });
  console.log('Deleted drafts');
  
  await prisma.phase1_4Job.updateMany({
    where: { keyword_id: { in: ['4c9fd98f-79ca-4a40-a54a-66d4eb1f3ded', '55d5f1ea-96dc-477e-ae1b-a56022cab2c8'] } },
    data: { status: 'pending', progress: 0, current_section: 'Reset' }
  });
  console.log('Reset jobs');
}
r().finally(() => prisma.$disconnect());
