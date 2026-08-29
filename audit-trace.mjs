import { PrismaClient } from './src/generated/client/index.js';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';

const connectionString = process.env.DATABASE_URL;
const pool = new pg.Pool({ connectionString });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  const job = await prisma.phase1_3Job.findFirst({
    orderBy: { started_at: 'desc' },
    include: { keyword: true, content_blueprint: true }
  });

  if (!job) return console.log("No job");
  
  const keywordId = job.keyword_id;
  const keyword = await prisma.keyword.findUnique({
    where: { id: keywordId },
    include: {
      recommendation: true,
      page_setup: true,
      metrics: { orderBy: { retrieved_at: 'desc' }, take: 1 },
      competitor_analyses: { include: { competitor_pages: true } },
      serp_snapshots: { orderBy: { retrieved_at: 'desc' }, take: 1 },
      project: { include: { website_profile: { include: { services: true, topics: true, locations: true, important_pages: true } } } }
    }
  });

  const phase0 = keyword.recommendation;
  const phase1_1 = keyword.page_setup;
  const phase1_2 = keyword.competitor_analyses[0];
  const website = keyword.project.website_profile;

  const context = `
You are an elite SEO Content Strategist. Your goal is to generate a complete Phase 1.3 SEO Content Blueprint.
This blueprint dictates exactly what content should be created, structured, and targeted for a specific keyword.
DO NOT WRITE THE FINAL ARTICLE. Only output the structured blueprint.

--- PHASE 0: APPROVED TOPIC ---
Target Keyword: ${keyword.keyword}
Target Region: ${keyword.target_region}
Topic: ${phase0.selected_topic}
Content Type: ${phase0.selected_content_type}
Search Intent (Initial): ${typeof phase0.primary_topic === 'string' ? JSON.parse(phase0.primary_topic).search_intent : phase0.primary_topic?.search_intent}

--- PHASE 1.1: PAGE SETUP ---
Approved URL: ${phase1_1.approved_url || phase1_1.recommended_url}
Approved Meta Title: ${phase1_1.approved_meta_title || phase1_1.recommended_meta_title}
Approved Meta Description: ${phase1_1.approved_meta_description || phase1_1.recommended_meta_description}

--- PHASE 1.2: ADVANCED COMPETITOR INTELLIGENCE ---
Final Strategy: ${JSON.stringify(phase1_2.final_strategy, null, 2)}
Topic Matrix: ${JSON.stringify(phase1_2.topic_matrix, null, 2)}
Content Gaps: ${JSON.stringify(phase1_2.content_gaps, null, 2)}
Keyword Gaps: ${JSON.stringify(phase1_2.keyword_gaps, null, 2)}
Entity Gaps: ${JSON.stringify(phase1_2.entity_gaps, null, 2)}
Our Website Advantages: ${JSON.stringify(phase1_2.our_website_advantages, null, 2)}
Competitors Analyzed:
${phase1_2.competitor_pages.map(p => `- Rank ${p.rank}: ${p.domain} (${p.url})`).join('\n')}

--- WEBSITE PROFILE ---
Business: ${website?.business_description || 'N/A'}
Services: ${website?.services?.map(s => s.name).join(', ') || 'N/A'}
Important Pages: ${website?.important_pages?.map(p => p.url).join(', ') || 'N/A'}
`;

  console.log("=== PHASE 1.3 PROMPT CONTEXT EXTRACT ===");
  if (context.includes('trust_strategy')) {
    console.log("trust_strategy: PRESENT");
  } else {
    console.log("trust_strategy: MISSING");
  }

  if (context.includes('internal_link_strategy')) {
    console.log("internal_link_strategy: PRESENT");
  } else {
    console.log("internal_link_strategy: MISSING");
  }

  // Also dump API response from DB directly
  console.log("\n=== CONTENT BLUEPRINT RECORD ===");
  console.log(JSON.stringify({
    internal_links: job.content_blueprint.internal_links,
    trust_elements: job.content_blueprint.trust_elements
  }, null, 2));

}

main().catch(console.error).finally(() => prisma.$disconnect());
