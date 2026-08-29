import 'dotenv/config';
import { describe, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import { processPhase1_4Job } from '@/lib/seo/phase1-4';
import fs from 'fs';

describe('Audit Phase 1.4 Generation', () => {
  it('runs generation and saves to JSON', async () => {
    const blogKwId = '4c9fd98f-79ca-4a40-a54a-66d4eb1f3ded';
    const serviceKwId = '55d5f1ea-96dc-477e-ae1b-a56022cab2c8';

    const blogKw = await prisma.keyword.findUnique({ where: { id: blogKwId } });
    const serviceKw = await prisma.keyword.findUnique({ where: { id: serviceKwId } });

    if (!blogKw || !serviceKw) {
      console.log('Skipping test: Required seed keywords not found in database.');
      return;
    }

    console.log(`Running Blog Generation for: ${blogKw.keyword}`);
    await processPhase1_4Job(blogKw.project_id, blogKw.id);

    console.log(`Running Service Generation for: ${serviceKw.keyword}`);
    await processPhase1_4Job(serviceKw.project_id, serviceKw.id);

    const blogDraft = await prisma.contentDraft.findUnique({ where: { keyword_id: blogKwId } });
    const serviceDraft = await prisma.contentDraft.findUnique({ where: { keyword_id: serviceKwId } });

    fs.writeFileSync('audit-blog.json', JSON.stringify(blogDraft, null, 2));
    fs.writeFileSync('audit-service.json', JSON.stringify(serviceDraft, null, 2));

    console.log('Finished writing audit-blog.json and audit-service.json');
  }, 600000); // 10 minute timeout
});
