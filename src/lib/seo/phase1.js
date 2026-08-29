import { generateText } from '@/lib/seo/ai-client';
import { prisma } from '@/lib/prisma';
import { checkCacheOrGenerate, buildCacheKey, AI_CACHE_TTL } from '@/lib/seo/ai-cache';

export async function generatePageSetupIntelligence(
  keywordObj,
  recommendationObj,
  websiteProfile,
  crawledPages,
  metrics,
  forceRegenerate = false
) {

  // 1. Prepare data for the prompt
  // Get all existing URLs and Titles to inform the URL structure and avoid cannibalization
  const existingPages = crawledPages.map(p => ({
    url: p.url,
    title: p.title,
    meta_description: p.meta_description
  }));

  const topic = recommendationObj.selected_topic;
  const contentType = recommendationObj.selected_content_type;

  const prompt = `
You are an expert SEO Strategist specializing in Technical and On-Page SEO.
Your task is to implement Phase 1.1: URL, Meta Title, and Meta Description Intelligence.

We have an APPROVED TOPIC for a specific keyword.
Keyword: "${keywordObj.keyword}"
Approved Topic: "${topic}"
Content Type: ${contentType}
Target Region: ${keywordObj.target_region}
Target Language: ${keywordObj.target_language}
Keyword Metrics: SV ${metrics?.search_volume || 'N/A'}, KD ${metrics?.keyword_difficulty || 'N/A'}

Website Profile:
${JSON.stringify(websiteProfile, null, 2)}

Existing Pages on Website:
${JSON.stringify(existingPages, null, 2)}

INSTRUCTIONS:
1. URL ANALYSIS:
Generate a recommended URL/slug. It must be short, descriptive, readable, lowercase, hyphen-separated, without stop words or keyword stuffing. 
IMPORTANT: Analyze the existing pages array. Align your URL structure with the existing website architecture (e.g., if they use /services/..., follow it).
Check for existing URL conflicts. Determine if there is an existing page that already targets this topic perfectly. 

2. URL QUALITY SCORE:
Evaluate the recommended URL (0-100 score) based on keyword relevance, length, and architecture consistency.

3. META TITLE:
Generate a recommended meta title. Include the primary keyword naturally, match search intent, differentiate from competitors, keep it concise but compelling.

4. META DESCRIPTION:
Generate a recommended meta description. Communicate value, match intent, include keyword, avoid generic claims.

5. CANNIBALIZATION CHECK:
Check if the keyword or topic severely conflicts with any of the "Existing Pages".

6. FINAL RECOMMENDATION:
Return strictly valid JSON matching this exact schema (no markdown formatting, just JSON):
{
  "decision": "CREATE_NEW_PAGE" | "OPTIMIZE_EXISTING_PAGE",
  "url": {
    "recommended": "String (e.g. /services/ai-development/)",
    "score": 0,
    "issues": ["Issue 1", "Issue 2" or empty]
  },
  "meta_title": {
    "recommended": "String",
    "character_count": 0,
    "analysis": {
      "primary_keyword_present": true,
      "search_intent_match": "String explanation",
      "competitor_differentiation": "String explanation"
    }
  },
  "meta_description": {
    "recommended": "String",
    "character_count": 0,
    "analysis": {
      "keyword_used": true,
      "intent_match": "String explanation",
      "differentiation": "String explanation"
    }
  },
  "cannibalization": {
    "status": "none" | "possible" | "high_risk",
    "conflicts": ["/existing-url-1"]
  }
}
`;

  const cacheKey = buildCacheKey(['generate_page_setup', keywordObj.id, topic, contentType, websiteProfile?.updated_at?.getTime()]);

  try {
    const responseText = await checkCacheOrGenerate(
      { cacheKey, operation: 'generate_page_setup', phase: '1.1', ttlDays: AI_CACHE_TTL.phase1_1, forceBypass: forceRegenerate },
      () => generateText(prompt, { 
        phase: '1.1', 
        operation: 'generate_page_setup', 
        responseMimeType: "application/json", 
        temperature: 0.2,
        validateFn: (t) => {
          let cleanText = typeof t === 'string' ? t : JSON.stringify(t);
          const match = cleanText.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
          if (match) {
            cleanText = match[1];
          } else {
            const firstBrace = cleanText.indexOf('{');
            const lastBrace = cleanText.lastIndexOf('}');
            if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
              cleanText = cleanText.substring(firstBrace, lastBrace + 1);
            }
          }
          JSON.parse(cleanText); // Throws if invalid, triggering retry
        }
      })
    );

    let parsed = responseText;
    if (typeof responseText === 'string') {
      let cleanText = responseText;
      const match = cleanText.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
      if (match) {
        cleanText = match[1];
      } else {
        const firstBrace = cleanText.indexOf('{');
        const lastBrace = cleanText.lastIndexOf('}');
        if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
          cleanText = cleanText.substring(firstBrace, lastBrace + 1);
        }
      }
      parsed = JSON.parse(cleanText);
    }
    return parsed;
  } catch (error) {
    console.error("Gemini Phase 1.1 Intelligence Error:", error);
    throw new Error("Failed to generate page setup intelligence.");
  }
}

export async function processPhase1Job(jobId, projectId, keywordId, forceRegenerate = false) {
  try {
    // Mark as running
    await prisma.phase1Job.update({
      where: { id: jobId },
      data: { status: 'generating', progress: 10 }
    });

    const keyword = await prisma.keyword.findUnique({
      where: { id: keywordId },
      include: { metrics: true }
    });

    const recommendation = await prisma.contentRecommendation.findUnique({
      where: { keyword_id: keywordId }
    });

    if (!recommendation || !recommendation.selected_topic) {
      throw new Error("Missing approved Phase 0 topic recommendation.");
    }

    await prisma.phase1Job.update({ where: { id: jobId }, data: { progress: 30 } });

    const websiteProfile = await prisma.websiteProfile.findUnique({
      where: { project_id: projectId },
      include: { services: true, topics: true, locations: true, important_pages: true }
    });

    // Get crawled pages for cannibalization check
    const crawlJob = await prisma.crawlJob.findFirst({
      where: { project_id: projectId, status: 'completed' },
      orderBy: { started_at: 'desc' },
      include: { crawled_pages: { select: { url: true, title: true, meta_description: true } } }
    });

    const crawledPages = crawlJob ? crawlJob.crawled_pages : [];
    const metrics = keyword.metrics && keyword.metrics.length > 0 ? keyword.metrics[0] : null;

    await prisma.phase1Job.update({ where: { id: jobId }, data: { progress: 60 } });

    // Generate Intelligence
    const aiResult = await generatePageSetupIntelligence(
      keyword,
      recommendation,
      websiteProfile,
      crawledPages,
      metrics,
      forceRegenerate
    );

    await prisma.phase1Job.update({ where: { id: jobId }, data: { progress: 90 } });

    // Upsert the recommendation
    const pageSetup = await prisma.pageSetupRecommendation.upsert({
      where: { keyword_id: keywordId },
      update: {
        recommended_url: aiResult.url.recommended,
        recommended_meta_title: aiResult.meta_title.recommended,
        recommended_meta_description: aiResult.meta_description.recommended,
        url_score: aiResult.url.score,
        url_issues: aiResult.url.issues || [],
        cannibalization_status: aiResult.cannibalization.status,
        cannibalization_conflicts: aiResult.cannibalization.conflicts || [],
        decision: aiResult.decision,
        phase1_job_id: jobId
      },
      create: {
        keyword_id: keywordId,
        phase1_job_id: jobId,
        recommended_url: aiResult.url.recommended,
        recommended_meta_title: aiResult.meta_title.recommended,
        recommended_meta_description: aiResult.meta_description.recommended,
        url_score: aiResult.url.score,
        url_issues: aiResult.url.issues || [],
        cannibalization_status: aiResult.cannibalization.status,
        cannibalization_conflicts: aiResult.cannibalization.conflicts || [],
        decision: aiResult.decision
      }
    });

    // Mark job completed
    await prisma.phase1Job.update({
      where: { id: jobId },
      data: {
        status: 'awaiting_user_decision',
        progress: 100,
        completed_at: new Date()
      }
    });

    return pageSetup;
  } catch (error) {
    console.error("Phase 1 Job Error:", error);
    await prisma.phase1Job.update({
      where: { id: jobId },
      data: {
        status: 'failed',
        error_message: error.message || 'Unknown error'
      }
    });
  }
}
