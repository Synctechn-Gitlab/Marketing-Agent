import 'dotenv/config';
import { prisma } from './src/lib/prisma.js';

async function main() {
  const keyword = await prisma.keyword.findFirst();
  if (!keyword) {
    console.log("No keywords found!");
    return;
  }
  
  console.log("Found keyword:", keyword.id);
  
  // Clean up any existing recommendation for this keyword to avoid unique constraint error
  await prisma.contentTypeRecommendation.deleteMany({
    where: { keyword_id: keyword.id }
  });
  
  console.log("Creating ContentTypeRecommendation...");
  
  const result = await prisma.contentTypeRecommendation.create({
    data: {
      keyword_id: keyword.id,
      serp_intent: "Unknown",
      serp_page_types: [ { url: "https://example.com", type: "blog" } ],
      website_alignment: "Insufficient Data",
      blog_score: 10,
      service_page_score: 35,
      recommended_type: "landing_page",
      reason: "Test reasoning.",
      confidence: "LOW",
      serp_status: "analyzed"
    }
  });
  
  console.log("Successfully created:", result);
}

main().catch(console.error).finally(() => prisma.$disconnect());
