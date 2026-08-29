import 'dotenv/config';
import { prisma } from './src/lib/prisma.js';

async function checkData() {
  const blogKw = await prisma.keyword.findFirst({
    where: { keyword: 'software development company' },
    include: {
      content_blueprints: { orderBy: { created_at: 'desc' }, take: 1 },
      recommendation: true,
      page_setup: true,
      competitor_analyses: { orderBy: { created_at: 'desc' }, take: 1 }
    }
  });

  const serviceKw = await prisma.keyword.findFirst({
    where: { keyword: 'ai development companies' },
    include: {
      content_blueprints: { orderBy: { created_at: 'desc' }, take: 1 },
      recommendation: true,
      page_setup: true,
      competitor_analyses: { orderBy: { created_at: 'desc' }, take: 1 }
    }
  });

  console.log('Blog KW:', blogKw ? 'Found' : 'Missing');
  if (blogKw) {
    const bp = blogKw.content_blueprints[0];
    console.log(' - BP ID:', bp?.id);
    console.log(' - BP Created:', bp?.created_at);
    console.log(' - FAQs:', bp?.faqs?.length);
    console.log(' - Links:', bp?.internal_links?.length);
    console.log(' - Trust:', bp?.trust_elements?.length);
    console.log(' - Sections:', bp?.sections?.length);
    console.log(' - Type:', blogKw.recommendation?.selected_content_type);
    console.log(' - Mode:', blogKw.page_setup?.decision);
  }

  console.log('\nService KW:', serviceKw ? 'Found' : 'Missing');
  if (serviceKw) {
    const bp = serviceKw.content_blueprints[0];
    console.log(' - BP ID:', bp?.id);
    console.log(' - BP Created:', bp?.created_at);
    console.log(' - FAQs:', bp?.faqs?.length);
    console.log(' - Links:', bp?.internal_links?.length);
    console.log(' - Trust:', bp?.trust_elements?.length);
    console.log(' - Sections:', bp?.sections?.length);
    console.log(' - Type:', serviceKw.recommendation?.selected_content_type);
    console.log(' - Mode:', serviceKw.page_setup?.decision);
  }
}

checkData()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
