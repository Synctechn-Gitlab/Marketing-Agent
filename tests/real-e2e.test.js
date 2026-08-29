import 'dotenv/config';
import { describe, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import { processPhase1_4Job } from '@/lib/seo/phase1-4';

describe('Real E2E Generation', () => {
  it('Runs Blog and Service generation', async () => {
    const blogKw = await prisma.keyword.findFirst({ where: { keyword: 'software development company' } });
    const serviceKw = await prisma.keyword.findFirst({ where: { keyword: 'ai development companies' } });

    if (!blogKw || !serviceKw) {
      console.log('Skipping test: Required keywords not found in database.');
      return;
    }

    console.log(`Blog KW ID: ${blogKw.id}`);
    console.log(`Service KW ID: ${serviceKw.id}`);

    // Clear draft to ensure fresh run
    await prisma.contentDraft.deleteMany({ where: { keyword_id: { in: [blogKw.id, serviceKw.id] } } });
    
    // Set job status
    await prisma.phase1_4Job.upsert({
      where: { keyword_id: blogKw.id },
      create: { project_id: blogKw.project_id, keyword_id: blogKw.id, status: 'pending' },
      update: { status: 'pending', progress: 0 }
    });
    await prisma.phase1_4Job.upsert({
      where: { keyword_id: serviceKw.id },
      create: { project_id: serviceKw.project_id, keyword_id: serviceKw.id, status: 'pending' },
      update: { status: 'pending', progress: 0 }
    });

    // Clear AI caches for phase 1.4 for these
    await prisma.aICache.deleteMany({ where: { phase: '1.4' } });

    console.log('Running Blog Generation (CREATE/ENHANCE)...');
    await processPhase1_4Job(blogKw.project_id, blogKw.id);

    console.log('Running Service Generation (CREATE/ENHANCE)...');
    await processPhase1_4Job(serviceKw.project_id, serviceKw.id);

    console.log('Generation completed.');
  }, 300000); // 5 min timeout
});
