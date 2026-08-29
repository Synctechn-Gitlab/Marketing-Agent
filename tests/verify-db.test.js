import { prisma } from '../src/lib/prisma.js';
import { randomUUID } from 'crypto';
import { test, expect } from 'vitest';

test('Verify DB Persistence', async () => {
  const kwId = randomUUID();
  
  // Need to create a fake keyword first because of foreign key constraint
  const project = await prisma.project.create({
    data: {
      project_name: 'Test Project',
      website_url: 'https://test.com',
      normalized_domain: 'test.com',
      target_region: 'US',
      target_language: 'en'
    }
  });

  const keyword = await prisma.keyword.create({
    data: {
      id: kwId,
      project_id: project.id,
      keyword: 'test keyword ' + Date.now(),
      normalized_keyword: 'test keyword ' + Date.now(),
      target_region: 'US',
      target_language: 'en'
    }
  });

  try {
    const rec = await prisma.contentTypeRecommendation.create({
      data: {
        keyword_id: kwId,
        serp_intent: 'Unknown',
        serp_page_types: [],
        website_alignment: 'Insufficient Data',
        blog_score: 10,
        service_page_score: 35,
        recommended_type: 'landing_page',
        reason: 'Search intent is unknown. SERP shows 0 blogs. Website alignment is Insufficient Data.',
        confidence: 'LOW',
        serp_status: 'analyzed'
      }
    });
    console.log('Successfully created record:', rec);
    expect(rec.confidence).toBe('LOW');
    expect(rec.serp_status).toBe('analyzed');
  } catch (error) {
    console.error('Error creating record:', error);
    throw error;
  } finally {
    // Cleanup
    await prisma.project.delete({ where: { id: project.id } });
  }
});
